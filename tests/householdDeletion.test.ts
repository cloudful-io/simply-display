import { randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { confirmsName } from '@/lib/confirmName'
import { decryptBytes, decryptSecret, encryptBytes, encryptSecret, openBytes, reencryptBytes } from '@/lib/crypto'
import { authenticateDevice, createHouseholdWithOwner } from '@/lib/db/entry'
import { addCalendar, addPhoto, getHousehold, getPhoto, saveGoogleGrant } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import { approvePairing, claimPairing, createPairingCode } from '@/lib/db/pairing'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { DEVICE_COOKIE } from '@/lib/deviceToken'
import { deleteHouseholdEverywhere } from '@/lib/householdDeletion'
import { rotateEncryption } from '@/lib/keyRotation'
import { hashPairingNonce, newPairingNonce } from '@/lib/pairingSecrets'
import { encryptedStore, householdFolder, memoryStore, newPhotoKey, thumbKey } from '@/lib/photoStore'
import { proxy } from '@/proxy'
import { freshDb } from './helpers/pglite'

const aKey = () => randomBytes(32).toString('base64')
const OLD = aKey()
const NEW = aKey()
const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv
const ON_OLD = env({ ENCRYPTION_KEY: OLD })
const ROTATING = env({ ENCRYPTION_KEY: NEW, ENCRYPTION_KEY_PREVIOUS: OLD })
const ON_NEW = env({ ENCRYPTION_KEY: NEW })

let db: Db
let close: () => Promise<void>
vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())

let households = 0
const aHousehold = async () =>
  (await createHouseholdWithOwner(db, { name: `D${++households}`, googleSub: `del-${households}`, email: 'o@example.com' })).householdId

describe('encryption with a previous key', () => {
  it('opens values under either key, writes with the current one, and says which opened it', () => {
    const old = encryptBytes(Buffer.from('photo'), 'households/a/1', ON_OLD)
    expect(() => decryptBytes(old, 'households/a/1', ON_NEW)).toThrow()
    expect(openBytes(old, 'households/a/1', ROTATING)).toEqual({ plaintext: Buffer.from('photo'), current: false })
    // Still bound to its context under the previous key.
    expect(() => decryptBytes(old, 'households/b/1', ROTATING)).toThrow()

    const fresh = encryptSecret('1//refresh', ROTATING)
    expect(decryptSecret(fresh, ON_NEW)).toBe('1//refresh')
    expect(openBytes(fresh, '', ROTATING).current).toBe(true)
  })

  it('re-encrypts with the current key only what needs it', () => {
    const old = encryptSecret('1//refresh', ON_OLD)
    const rotated = reencryptBytes(old, '', ROTATING)!
    expect(decryptSecret(rotated, ON_NEW)).toBe('1//refresh')
    expect(reencryptBytes(rotated, '', ROTATING)).toBeNull()
  })

  it('refuses an invalid previous key rather than ignoring it', () => {
    const old = encryptSecret('x', ON_OLD)
    expect(() => decryptSecret(old, env({ ENCRYPTION_KEY: NEW, ENCRYPTION_KEY_PREVIOUS: 'not-a-key' }))).toThrow(/ENCRYPTION_KEY_PREVIOUS/)
  })
})

describe('rotating the encryption key', () => {
  it('re-encrypts every stored token, iCal address and photo, and can run again', async () => {
    const a = await aHousehold()
    const b = await aHousehold()
    await saveGoogleGrant(db, a, { encryptedRefreshToken: encryptSecret('1//token-a', ON_OLD), scopes: ['openid'] })
    await saveGoogleGrant(db, b, { encryptedRefreshToken: encryptSecret('1//token-b', ON_OLD), scopes: ['openid'] })
    await addCalendar(db, a, { source: 'ical', encryptedIcalUrl: encryptSecret('https://example.com/secret.ics', ON_OLD), displayName: 'School', position: 0 })
    const raw = memoryStore()
    const keyA = newPhotoKey(a)
    await encryptedStore(raw, ON_OLD).put(keyA, Buffer.from('jpeg:a'), 'image/jpeg')
    await encryptedStore(raw, ON_OLD).put(thumbKey(keyA), Buffer.from('thumb:a'), 'image/jpeg')
    const photoRow = await addPhoto(db, a, { pickerMediaId: 'pa', storageKey: keyA, width: 2560, height: 1920, position: 0 })
    // A photo copied before thumbnails existed.
    const keyB = newPhotoKey(a)
    await encryptedStore(raw, ON_OLD).put(keyB, Buffer.from('jpeg:b'), 'image/jpeg')
    await addPhoto(db, a, { pickerMediaId: 'pb', storageKey: keyB, width: 2560, height: 1920, position: 1 })
    // Left by an interrupted copy: no row points at it, so it's left alone.
    const orphan = newPhotoKey(a)
    await encryptedStore(raw, ON_OLD).put(orphan, Buffer.from('jpeg:x'), 'image/jpeg')

    const first = await rotateEncryption(db, raw, ROTATING)
    expect(first.googleTokens).toMatchObject({ rotated: 2, failed: [] })
    expect(first.icalAddresses).toMatchObject({ rotated: 1, failed: [] })
    expect(first.photos).toEqual({ rotated: 2, current: 0, failed: [] })

    // Everything now opens with the new key alone.
    const { rows: grants } = await db.query<{ t: Uint8Array }>('SELECT encrypted_refresh_token AS t FROM google_grants')
    const tokens = grants.map((g) => decryptSecret(g.t, ON_NEW))
    expect(tokens).toEqual(expect.arrayContaining(['1//token-a', '1//token-b']))
    const { rows: cals } = await db.query<{ u: Uint8Array }>('SELECT encrypted_ical_url AS u FROM calendars WHERE encrypted_ical_url IS NOT NULL')
    expect(cals.map((c) => decryptSecret(c.u, ON_NEW))).toEqual(['https://example.com/secret.ics'])
    // Each photo moved to new files (never overwritten), and the old ones are gone.
    const moved = (await getPhoto(db, a, photoRow.id))!
    expect(moved.storageKey).not.toBe(keyA)
    expect(moved.storageKey.startsWith(householdFolder(a))).toBe(true)
    const photo = (await encryptedStore(raw, ON_NEW).get(moved.storageKey))!
    expect(await new Response(photo.body).text()).toBe('jpeg:a')
    expect(photo.contentType).toBe('image/jpeg')
    const thumb = (await encryptedStore(raw, ON_NEW).get(thumbKey(moved.storageKey)))!
    expect(await new Response(thumb.body).text()).toBe('thumb:a')
    for (const key of [keyA, thumbKey(keyA), keyB]) expect(raw.files.has(key)).toBe(false)
    expect(raw.files.has(orphan)).toBe(true)
    expect(await raw.list(householdFolder(a))).toHaveLength(4) // a's copy and thumbnail, b's copy, the orphan

    const again = await rotateEncryption(db, raw, ROTATING)
    expect(again.googleTokens.rotated).toBe(0)
    expect(again.googleTokens.current).toBeGreaterThanOrEqual(2)
    expect(again.photos).toEqual({ rotated: 0, current: 2, failed: [] })
  })

  it('reports what neither key opens, without changing it', async () => {
    const h = await aHousehold()
    const stranger = encryptSecret('1//other', env({ ENCRYPTION_KEY: aKey() }))
    await saveGoogleGrant(db, h, { encryptedRefreshToken: stranger, scopes: ['openid'] })
    const report = await rotateEncryption(db, null, ROTATING)
    expect(report.photos).toBeNull()
    expect(report.googleTokens.failed).toHaveLength(1)
    expect(report.googleTokens.failed[0]).not.toContain('1//other')
    const { rows } = await db.query<{ t: Uint8Array }>(
      'SELECT g.encrypted_refresh_token AS t FROM google_grants g JOIN owners o ON o.id = g.owner_id WHERE o.household_id = $1',
      [h],
    )
    expect(Buffer.from(rows[0].t).equals(stranger)).toBe(true)
  })
})

/** A tablet paired with the household, as the pairing flow leaves it. */
async function aPairedTablet(household: HouseholdId) {
  const nonce = hashPairingNonce(newPairingNonce())
  const { code } = await createPairingCode(db, nonce)
  await approvePairing(db, household, { code, name: 'Kitchen' })
  return (await claimPairing(db, code, nonce))!.token
}

/** Google's revoke endpoint: records the tokens it was sent. */
function fakeGoogle(answer: () => Response = () => new Response('{}')) {
  const revoked: string[] = []
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    expect(String(input)).toBe('https://oauth2.googleapis.com/revoke')
    revoked.push(new URLSearchParams(String(init?.body)).get('token')!)
    return answer()
  }) as typeof fetch
  return { revoked, fetchImpl }
}

const TABLES_WITH_HOUSEHOLD = ['owners', 'devices', 'calendars', 'photos']

async function rowsFor(h: HouseholdId): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const table of TABLES_WITH_HOUSEHOLD) {
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE household_id = $1`, [h])
    counts[table] = rows[0].n
  }
  const grants = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM google_grants g WHERE NOT EXISTS (SELECT 1 FROM owners o WHERE o.id = g.owner_id)',
  )
  counts.orphanGrants = grants.rows[0].n
  return counts
}

/** A household with something of everything: a grant, a tablet, calendars, photos and their files. */
async function aFullHousehold(store: ReturnType<typeof memoryStore>) {
  const h = await aHousehold()
  await saveGoogleGrant(db, h, { encryptedRefreshToken: encryptSecret(`1//refresh-${h}`, ON_NEW), scopes: ['openid'] })
  const tablet = await aPairedTablet(h)
  await addCalendar(db, h, { source: 'google', googleCalendarId: 'family@group.calendar.google.com', displayName: 'Family', position: 0 })
  await addCalendar(db, h, { source: 'ical', encryptedIcalUrl: encryptSecret('https://example.com/s.ics', ON_NEW), displayName: 'School', position: 1 })
  const key = newPhotoKey(h)
  await addPhoto(db, h, { pickerMediaId: 'm1', storageKey: key, width: 2560, height: 1920, position: 0 })
  await store.put(key, Buffer.from('x'), 'application/octet-stream')
  await store.put(thumbKey(key), Buffer.from('x'), 'application/octet-stream')
  // Left behind by an interrupted copy: no row points at it.
  await store.put(newPhotoKey(h), Buffer.from('x'), 'application/octet-stream')
  return { h, tablet }
}

describe('deleting a household', () => {
  it('revokes Google, deletes its files and every row, and sends its tablets back to /pair', async () => {
    const store = memoryStore()
    const { h, tablet } = await aFullHousehold(store)
    const other = await aFullHousehold(store)
    const google = fakeGoogle()

    const result = await deleteHouseholdEverywhere(db, h, { store, env: ON_NEW, fetchImpl: google.fetchImpl })
    expect(result).toEqual({ deleted: true, google: 'revoked', files: 3 })
    expect(google.revoked).toEqual([`1//refresh-${h}`])

    expect(await getHousehold(db, h)).toBeNull()
    expect(await rowsFor(h)).toEqual({ owners: 0, devices: 0, calendars: 0, photos: 0, orphanGrants: 0 })
    expect(await store.list(householdFolder(h))).toEqual([])
    expect(await authenticateDevice(db, tablet)).toBeNull()

    // The other household keeps everything.
    expect(await rowsFor(other.h)).toEqual({ owners: 1, devices: 1, calendars: 2, photos: 1, orphanGrants: 0 })
    expect(await store.list(householdFolder(other.h))).toHaveLength(3)
    expect(await authenticateDevice(db, other.tablet)).not.toBeNull()

    // The tablet's next visit: its token no longer works, so it's cleared and sent to pairing.
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    vi.stubEnv('AUTH_SECRET', 'a'.repeat(48))
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret')
    const res = await proxy(new NextRequest('https://display.test/', { headers: { cookie: `${DEVICE_COOKIE}=${tablet}` } }))
    expect(res.headers.get('location')).toBe('https://display.test/pair')
    vi.unstubAllEnvs()
  })

  it('still deletes when Google is unreachable, and says the grant was not revoked', async () => {
    const store = memoryStore()
    const { h } = await aFullHousehold(store)
    const google = fakeGoogle(() => new Response('{"error":"server_error"}', { status: 503 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await deleteHouseholdEverywhere(db, h, { store, env: ON_NEW, fetchImpl: google.fetchImpl })).toMatchObject({
      deleted: true,
      google: 'failed',
    })
    expect(await getHousehold(db, h)).toBeNull()
  })

  it('counts a grant Google no longer knows as revoked, and a household without one as having none', async () => {
    const store = memoryStore()
    const { h } = await aFullHousehold(store)
    const gone = fakeGoogle(() => new Response('{"error":"invalid_token"}', { status: 400 }))
    expect((await deleteHouseholdEverywhere(db, h, { store, env: ON_NEW, fetchImpl: gone.fetchImpl })).google).toBe('revoked')

    const bare = await aHousehold()
    const none = fakeGoogle()
    expect(await deleteHouseholdEverywhere(db, bare, { store, env: ON_NEW, fetchImpl: none.fetchImpl })).toEqual({
      deleted: true,
      google: 'no-grant',
      files: 0,
    })
    expect(none.revoked).toEqual([])
  })

  it('deletes nothing when its photo copies cannot be deleted', async () => {
    const store = memoryStore()
    const { h } = await aFullHousehold(store)
    const google = fakeGoogle()
    await expect(deleteHouseholdEverywhere(db, h, { store: null, env: ON_NEW, fetchImpl: google.fetchImpl })).rejects.toThrow(/photo/i)
    const failing = { ...store, delete: async () => Promise.reject(new Error('Blob unavailable')) }
    await expect(deleteHouseholdEverywhere(db, h, { store: failing, env: ON_NEW, fetchImpl: google.fetchImpl })).rejects.toThrow(/Blob/)
    expect(await getHousehold(db, h)).not.toBeNull()
    expect(await rowsFor(h)).toMatchObject({ owners: 1, photos: 1 })
    // Google access is kept too, so the household still works.
    expect(google.revoked).toEqual([])
  })
})

describe('confirming the deletion', () => {
  it("needs the household's name, ignoring case and spacing", () => {
    expect(confirmsName('  the yips ', 'The  Yips')).toBe(true)
    expect(confirmsName('The Yip', 'The Yips')).toBe(false)
    expect(confirmsName('', '')).toBe(false)
  })
})
