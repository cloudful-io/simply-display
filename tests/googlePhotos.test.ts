import { randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET as photosGet } from '@/app/api/photos/route'
import { GET as photoGet } from '@/app/api/photos/[id]/route'
import { encryptSecret } from '@/lib/crypto'
import { createHouseholdWithOwner } from '@/lib/db/entry'
import { getPhoto, listPhotos, saveGoogleGrant } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { GoogleAccessError } from '@/lib/googleCalendar'
import {
  createPickerSession,
  downloadPhoto,
  durationMs,
  fittedSize,
  isPickerSessionId,
  MAX_PHOTOS,
  pickedPhotos,
  type PickedMediaItem,
} from '@/lib/googlePhotos'
import { CALENDAR_SCOPES, PHOTOS_SCOPES } from '@/lib/googleScopes'
import { importStep, slideshowPhotos, type ImportStep } from '@/lib/householdPhotos'
import { loadPhotoSettings } from '@/lib/photoSettings'
import { encryptedStore, memoryStore, newPhotoKey, thumbKey } from '@/lib/photoStore'
import { freshDb } from './helpers/pglite'

const ENV = {
  ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'secret',
  BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_test',
} as unknown as NodeJS.ProcessEnv

const item = (id: string, extra: Partial<PickedMediaItem> = {}): PickedMediaItem => ({
  id,
  type: 'PHOTO',
  mediaFile: { baseUrl: `https://lh3.googleusercontent.com/picked/${id}`, mimeType: 'image/jpeg', mediaFileMetadata: { width: 4032, height: 3024 } },
  ...extra,
})

describe('reading the Picker', () => {
  it('keeps photos with a link and a size, in order, once each, sized to fit the screen', () => {
    const items: PickedMediaItem[] = [
      item('a'),
      item('video', { type: 'VIDEO' }),
      item('a'),
      item('nosize', { mediaFile: { baseUrl: 'https://lh3.googleusercontent.com/x' } }),
      item('insecure', { mediaFile: { baseUrl: 'http://example.com/x', mediaFileMetadata: { width: 10, height: 10 } } }),
      item('small', { mediaFile: { baseUrl: 'https://lh3.googleusercontent.com/s', mediaFileMetadata: { width: '800', height: '1200' } } }),
      { type: 'PHOTO' },
    ]
    expect(pickedPhotos(items)).toEqual([
      { mediaId: 'a', baseUrl: 'https://lh3.googleusercontent.com/picked/a', width: 2560, height: 1920 },
      { mediaId: 'small', baseUrl: 'https://lh3.googleusercontent.com/s', width: 800, height: 1200 },
    ])
  })

  it('fits sizes without enlarging, and reads durations', () => {
    expect(fittedSize(3024, 4032)).toEqual({ width: 1920, height: 2560 })
    expect(fittedSize(100, 50)).toEqual({ width: 100, height: 50 })
    expect(durationMs('5s', 0)).toBe(5000)
    expect(durationMs('1.5s', 0)).toBe(1500)
    expect(durationMs(undefined, 42)).toBe(42)
    expect(isPickerSessionId('abc-DEF_123')).toBe(true)
    expect(isPickerSessionId('../x')).toBe(false)
  })

  it('creates a session limited to the room left, and polls no faster than every 2 seconds', async () => {
    let sent: unknown
    const f = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body))
      return new Response(JSON.stringify({ id: 's1', pickerUri: 'https://photos.google.com/picker/s1', pollingConfig: { pollInterval: '0.5s' } }))
    }) as unknown as typeof fetch
    expect(await createPickerSession('t', 25, f)).toEqual({ id: 's1', pickerUri: 'https://photos.google.com/picker/s1', done: false, pollMs: 2000 })
    expect(sent).toEqual({ pickingConfig: { maxItemCount: '25' } })
  })

  it('downloads a sized copy with the access token, and only images of a sane size', async () => {
    const photo = pickedPhotos([item('a')])[0]
    let asked = ''
    const ok = (async (url: string, init: RequestInit) => {
      asked = `${url} ${new Headers(init.headers).get('authorization')}`
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/jpeg' } })
    }) as unknown as typeof fetch
    expect(await downloadPhoto('tok', photo, ok)).toEqual({ bytes: new Uint8Array([1, 2, 3]), contentType: 'image/jpeg' })
    expect(asked).toBe('https://lh3.googleusercontent.com/picked/a=w2560-h2560 Bearer tok')
    const html = (async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })) as unknown as typeof fetch
    await expect(downloadPhoto('tok', photo, html)).rejects.toThrow(/type/)
    const empty = (async () => new Response(new Uint8Array(), { headers: { 'Content-Type': 'image/png' } })) as unknown as typeof fetch
    await expect(downloadPhoto('tok', photo, empty)).rejects.toThrow(/size/)
  })
})

// ---------- A fake Google Photos Picker ----------

interface FakePicker {
  fetch: typeof fetch
  items: PickedMediaItem[]
  done: boolean
  token: 'ok' | 'invalid_grant'
  /** Media ids whose download fails. */
  broken: Set<string>
  deleted: string[]
  downloads: number
}

function fakePicker(): FakePicker {
  const fake: FakePicker = {
    items: [],
    done: true,
    token: 'ok',
    broken: new Set(),
    deleted: [],
    downloads: 0,
    fetch: (async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
      if (url.host === 'oauth2.googleapis.com') {
        return fake.token === 'ok' ? json({ access_token: 'tok', expires_in: 3599 }) : json({ error: 'invalid_grant' }, 400)
      }
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer tok')
      if (url.host === 'lh3.googleusercontent.com') {
        const id = url.pathname.split('/').pop()!.replace(/=.*$/, '')
        fake.downloads++
        if (fake.broken.has(id)) return new Response('gone', { status: 404 })
        const thumb = url.pathname.endsWith('=w192-h192-c')
        if (!thumb) expect(url.pathname).toMatch(/=w2560-h2560$/)
        return new Response(new TextEncoder().encode(`${thumb ? 'thumb' : 'jpeg'}:${id}`), { headers: { 'Content-Type': 'image/jpeg' } })
      }
      if (url.pathname.startsWith('/v1/sessions/')) {
        if (init?.method === 'DELETE') {
          fake.deleted.push(url.pathname.split('/').pop()!)
          return json({})
        }
        // Like Google: checking on a session doesn't send the Picker link again.
        return json({ id: 'sess', mediaItemsSet: fake.done })
      }
      if (url.pathname === '/v1/mediaItems') {
        expect(url.searchParams.get('sessionId')).toBe('sess')
        const start = Number(url.searchParams.get('pageToken') ?? 0)
        const page = fake.items.slice(start, start + 100)
        return json({ mediaItems: page, ...(start + 100 < fake.items.length ? { nextPageToken: String(start + 100) } : {}) })
      }
      return json({}, 404)
    }) as typeof fetch,
  }
  return fake
}

let db: Db
let close: () => Promise<void>
let households = 0
let signedIn: HouseholdId | null = null
/** What Blob storage would hold, and the encrypted store the app uses on top of it. */
const raw = memoryStore()
const store = encryptedStore(raw, ENV)

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))
vi.mock('@/lib/household', () => ({ currentHouseholdId: () => Promise.resolve(signedIn), currentViewer: () => Promise.resolve('device') }))
vi.mock('@/lib/photoStore', async (original) => ({ ...(await original<typeof import('@/lib/photoStore')>()), blobStore: () => store }))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())
afterEach(() => vi.unstubAllEnvs())

const aHousehold = async () =>
  (await createHouseholdWithOwner(db, { name: `P${++households}`, googleSub: `gp-${households}`, email: 'o@example.com' })).householdId

async function connect(householdId: HouseholdId, scopes: readonly string[] = PHOTOS_SCOPES) {
  await saveGoogleGrant(db, householdId, { encryptedRefreshToken: encryptSecret('1//refresh', ENV), scopes: ['openid', ...scopes] })
}

/** Runs import steps until done, as the settings page does. */
async function importAll(h: HouseholdId, fake: FakePicker, replace: boolean, batch = 2): Promise<{ steps: ImportStep[]; last: ImportStep }> {
  const steps: ImportStep[] = []
  let failed: string[] = []
  for (let i = 0; i < 400; i++) {
    const step = await importStep(db, h, 'sess', { replace, failed, store, env: ENV, fetchImpl: fake.fetch, batch })
    steps.push(step)
    if (step.status !== 'copying') return { steps, last: step }
    failed = step.failed
  }
  throw new Error('import never finished')
}

const mediaIds = async (h: HouseholdId) => (await listPhotos(db, h)).map((p) => p.pickerMediaId).sort()

describe('importing picked photos', () => {
  it('waits while the owner is still picking', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.done = false
    expect(await importStep(db, h, 'sess', { replace: false, failed: [], store, env: ENV, fetchImpl: fake.fetch })).toEqual({ status: 'picking' })
  })

  it('copies the picked photos a few at a time into the household folder, then closes the session', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a'), item('b'), item('c'), item('clip', { type: 'VIDEO' }), item('d'), item('e')]
    const { steps, last } = await importAll(h, fake, false)
    expect(steps.map((s) => (s.status === 'copying' ? `${s.ready}/${s.total}` : s.status))).toEqual(['2/5', '4/5', 'done'])
    expect(last).toEqual({ status: 'done', ready: 5, count: 5, failed: [], overLimit: 0, skipped: 1, kept: false })
    expect(fake.deleted).toEqual(['sess'])
    const photos = await listPhotos(db, h)
    expect(photos.map((p) => p.pickerMediaId).sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    for (const p of photos) {
      expect(p.storageKey.startsWith(`households/${h}/`)).toBe(true)
      // Storage holds only ciphertext, with nothing about the photo readable.
      const stored = raw.files.get(p.storageKey)!
      expect(stored.contentType).toBe('application/octet-stream')
      expect(Buffer.from(stored.bytes).toString('latin1')).not.toMatch(/jpeg/)
      const file = (await store.get(p.storageKey))!
      expect(file.contentType).toBe('image/jpeg')
      expect(await new Response(file.body).text()).toBe(`jpeg:${p.pickerMediaId}`)
      // A square thumbnail beside it, encrypted the same way.
      expect(Buffer.from(raw.files.get(thumbKey(p.storageKey))!.bytes).toString('latin1')).not.toMatch(/thumb/)
      expect(await new Response((await store.get(thumbKey(p.storageKey)))!.body).text()).toBe(`thumb:${p.pickerMediaId}`)
      expect(p).toMatchObject({ width: 2560, height: 1920 })
    }
  })

  it('can say how many photos a finished pick has to copy before copying any', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a'), item('b'), item('c')]
    const step = await importStep(db, h, 'sess', { replace: false, failed: [], store, env: ENV, fetchImpl: fake.fetch, copy: false })
    expect(step).toEqual({ status: 'copying', ready: 0, total: 3, failed: [] })
    expect(fake.downloads).toBe(0)
    fake.done = false
    expect(await importStep(db, h, 'sess', { replace: false, failed: [], store, env: ENV, fetchImpl: fake.fetch, copy: false })).toEqual({ status: 'picking' })
  })

  it('adds to the photos already there without copying them again', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a'), item('b')]
    await importAll(h, fake, false)
    const downloads = fake.downloads
    fake.items = [item('b'), item('c')]
    const { last } = await importAll(h, fake, false)
    expect(last).toMatchObject({ status: 'done', ready: 2, count: 3 })
    expect(fake.downloads - downloads).toBe(2) // c's copy and its thumbnail
    expect(await mediaIds(h)).toEqual(['a', 'b', 'c'])
  })

  it('replaces: keeps photos picked again, removes the rest and their copies', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a'), item('b'), item('c')]
    await importAll(h, fake, false)
    const before = await listPhotos(db, h)
    const removedKeys = before.filter((p) => p.pickerMediaId !== 'b').map((p) => p.storageKey)
    fake.items = [item('b'), item('x')]
    const { last } = await importAll(h, fake, true)
    expect(last).toMatchObject({ status: 'done', ready: 2, count: 2 })
    expect(await mediaIds(h)).toEqual(['b', 'x'])
    for (const key of removedKeys) {
      expect(raw.files.has(key)).toBe(false)
      expect(raw.files.has(thumbKey(key))).toBe(false)
    }
  })

  it('keeps the photos when a replacing pick has nothing to replace them with', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a'), item('b')]
    await importAll(h, fake, false)
    const keys = (await listPhotos(db, h)).map((p) => p.storageKey)

    // Only a video: nothing the display can show.
    fake.items = [item('v', { type: 'VIDEO' })]
    expect((await importAll(h, fake, true)).last).toMatchObject({ status: 'done', ready: 0, count: 2, skipped: 1, kept: true })
    // Every copy fails.
    fake.items = [item('x'), item('y')]
    fake.broken = new Set(['x', 'y'])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await importAll(h, fake, true)).last).toMatchObject({ status: 'done', ready: 0, count: 2, kept: true })

    expect(await mediaIds(h)).toEqual(['a', 'b'])
    for (const key of keys) expect(raw.files.has(key)).toBe(true)
  })

  it('skips a photo that fails to copy instead of trying it forever', async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a'), item('bad'), item('c')]
    fake.broken.add('bad')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { last } = await importAll(h, fake, false)
    expect(last).toEqual({ status: 'done', ready: 2, count: 2, failed: ['bad'], overLimit: 0, skipped: 0, kept: false })
  })

  it(`stops at ${MAX_PHOTOS} photos`, async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = Array.from({ length: MAX_PHOTOS + 3 }, (_, i) => item(`p${i}`))
    const { last } = await importAll(h, fake, false, 500)
    expect(last).toMatchObject({ status: 'done', count: MAX_PHOTOS, overLimit: 3 })
    fake.items = [item('more')]
    expect((await importAll(h, fake, false)).last).toMatchObject({ status: 'done', count: MAX_PHOTOS, overLimit: 1 })
  })

  it('needs photo access, and treats a revoked grant as needing to reconnect', async () => {
    const h = await aHousehold()
    const fake = fakePicker()
    fake.items = [item('a')]
    const run = () => importStep(db, h, 'sess', { replace: false, failed: [], store, env: ENV, fetchImpl: fake.fetch })
    await expect(run()).rejects.toBeInstanceOf(GoogleAccessError)
    await connect(h, CALENDAR_SCOPES)
    await expect(run()).rejects.toBeInstanceOf(GoogleAccessError)
    await connect(h, [...CALENDAR_SCOPES, ...PHOTOS_SCOPES])
    fake.token = 'invalid_grant'
    await expect(run()).rejects.toBeInstanceOf(GoogleAccessError)
  })
})

describe('the settings page Photos section', () => {
  it('says what is missing, then how many photos there are', async () => {
    const h = await aHousehold()
    expect(await loadPhotoSettings(db, h, { ...ENV, BLOB_READ_WRITE_TOKEN: '' })).toMatchObject({ status: 'misconfigured' })
    expect(await loadPhotoSettings(db, h, { ...ENV, ENCRYPTION_KEY: '' })).toMatchObject({ status: 'misconfigured' })
    expect(await loadPhotoSettings(db, h, ENV)).toEqual({ status: 'not-connected', count: 0 })
    await connect(h)
    expect(await loadPhotoSettings(db, h, ENV)).toEqual({ status: 'connected', count: 0, photos: [] })
    const fake = fakePicker()
    fake.items = [item('a'), item('b')]
    await importAll(h, fake, false)
    const ids = (await listPhotos(db, h)).map((p) => p.id)
    expect(await loadPhotoSettings(db, h, ENV)).toEqual({
      status: 'connected',
      count: 2,
      photos: ids.map((id) => ({ id, url: `/api/photos/${id}?size=thumb` })),
    })
  })
})

describe('the photo routes in household mode', () => {
  it("lists the household's copies and serves each only to its own household", async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    const h = await aHousehold()
    const other = await aHousehold()
    await connect(h)
    const fake = fakePicker()
    fake.items = [item('a')]
    await importAll(h, fake, false)

    signedIn = h
    const list = await (await photosGet()).json()
    expect(list).toEqual({ photos: await slideshowPhotos(db, h) })
    const [photo] = list.photos
    expect(photo).toMatchObject({ width: 2560, height: 1920, sized: true })
    const id = photo.url.split('/').pop()

    const get = (photoId: string) => photoGet(new NextRequest(`https://display.test/api/photos/${photoId}`), { params: Promise.resolve({ id: photoId }) })
    const res = await get(id)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect(res.headers.get('cache-control')).toContain('private')
    expect(await res.text()).toBe('jpeg:a')
    // The thumbnail, or the full copy for a photo copied before thumbnails were.
    const thumbOf = (photoId: string) =>
      photoGet(new NextRequest(`https://display.test/api/photos/${photoId}?size=thumb`), { params: Promise.resolve({ id: photoId }) })
    expect(await (await thumbOf(id)).text()).toBe('thumb:a')
    await store.delete([thumbKey((await getPhoto(db, h, id))!.storageKey)])
    expect(await (await thumbOf(id)).text()).toBe('jpeg:a')

    signedIn = other
    expect((await get(id)).status).toBe(404)
    expect(await (await photosGet()).json()).toEqual({ photos: [] })
    expect((await get('not-a-uuid')).status).toBe(404)
  })

  it('encrypts each copy for its own key, and needs the same ENCRYPTION_KEY to read it', async () => {
    const mem = memoryStore()
    const enc = encryptedStore(mem, ENV)
    await enc.put('households/a/1', new TextEncoder().encode('photo-a'), 'image/png')
    const file = (await enc.get('households/a/1'))!
    expect(file.contentType).toBe('image/png')
    expect(await new Response(file.body).text()).toBe('photo-a')
    // Moved under another household's key, it won't open.
    mem.files.set('households/b/1', mem.files.get('households/a/1')!)
    await expect(enc.get('households/b/1')).rejects.toThrow()
    // Nor with another key.
    const otherKey = { ...ENV, ENCRYPTION_KEY: randomBytes(32).toString('base64') } as unknown as NodeJS.ProcessEnv
    await expect(encryptedStore(mem, otherKey).get('households/a/1')).rejects.toThrow()
    expect(await enc.get('households/a/missing')).toBeNull()
  })

  it('keeps each household in its own folder', () => {
    expect(newPhotoKey('h1')).toMatch(/^households\/h1\/[0-9a-f-]{36}$/)
    expect(newPhotoKey('h1')).not.toBe(newPhotoKey('h1'))
  })
})
