import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET as authGet } from '@/app/api/auth/[...nextauth]/route'
import { POST as start } from '@/app/api/pair/start/route'
import { POST as status } from '@/app/api/pair/status/route'
import { approveTablet } from '@/app/pair/approve/actions'
import { createHouseholdWithOwner } from '@/lib/db/entry'
import { listDevices } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import { createPairingCode } from '@/lib/db/pairing'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { PAIRING_POLL_MS, PAIRING_TTL_MS } from '@/lib/pairing'
import { hashPairingNonce, newPairingNonce } from '@/lib/pairingSecrets'
import { checkLimits, clientIp, LIMITS, memoryStore, postgresStore, waitMessage, type Limit } from '@/lib/rateLimit'
import { freshDb } from './helpers/pglite'

let db: Db
let close: () => Promise<void>
let signedIn: HouseholdId | null = null
let ip = '198.51.100.1'

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))
vi.mock('@/lib/household', () => ({ currentHouseholdId: () => Promise.resolve(signedIn) }))
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': ip })) }))
// The Auth.js handlers themselves aren't under test here, only the limit in front of them.
vi.mock('@/auth', () => ({ handlers: { GET: () => new Response('{}', { status: 200 }), POST: () => new Response('{}', { status: 200 }) } }))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())

const T0 = new Date('2026-12-01T12:00:00Z')
const MINUTE = 60_000

describe('the limiter', () => {
  const limit: Limit = { name: 'test', max: 3, windowMs: 10 * MINUTE }

  it('allows up to the limit in a window, then says how long until it resets', async () => {
    const store = memoryStore()
    for (let i = 0; i < 3; i++) expect(await checkLimits(store, [{ limit, subject: 'a' }], T0)).toEqual({ ok: true })
    expect(await checkLimits(store, [{ limit, subject: 'a' }], new Date(T0.getTime() + 4 * MINUTE))).toEqual({
      ok: false,
      retryAfterSeconds: 6 * 60,
    })
    expect(await checkLimits(store, [{ limit, subject: 'b' }], T0)).toEqual({ ok: true })
    expect(await checkLimits(store, [{ limit, subject: 'a' }], new Date(T0.getTime() + 10 * MINUTE))).toEqual({ ok: true })
  })

  it('refuses if any of several limits is over, and keeps only hashes of what it counts', async () => {
    const store = memoryStore()
    const other: Limit = { name: 'other', max: 100, windowMs: MINUTE }
    for (let i = 0; i < 3; i++) await checkLimits(store, [{ limit, subject: '203.0.113.9' }], T0)
    expect(await checkLimits(store, [{ limit: other, subject: 'x' }, { limit, subject: '203.0.113.9' }], T0)).toMatchObject({ ok: false })
    expect([...store.counts.keys()].join()).not.toContain('203.0.113.9')
  })

  it("leaves normal use alone: three tablets on one connection pairing for an hour", async () => {
    const store = memoryStore()
    const subject = '198.51.100.20'
    for (let t = 0; t < 60 * MINUTE; t += PAIRING_POLL_MS) {
      const now = new Date(T0.getTime() + t)
      for (let tablet = 0; tablet < 3; tablet++) {
        const hits = [
          { limit: LIMITS.pairStatusPerIp, subject },
          { limit: LIMITS.pairStatusPerCode, subject: `code-${tablet}-${Math.floor(t / PAIRING_TTL_MS)}` },
        ]
        if (t % PAIRING_TTL_MS === 0) hits.push({ limit: LIMITS.pairStartPerIp, subject }, { limit: LIMITS.pairStartPerTablet, subject: `tablet-${tablet}` })
        expect((await checkLimits(store, hits, now)).ok).toBe(true)
      }
    }
  })

  it('reads the client IP from the platform headers', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }))).toBe('203.0.113.5')
    expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.6' }))).toBe('203.0.113.6')
    expect(clientIp(new Headers())).toBe('unknown')
    expect(clientIp(new Headers({ 'x-forwarded-for': 'x'.repeat(100) }))).toBe('unknown')
  })

  it('words the wait for people', () => {
    expect(waitMessage(30)).toBe('Wait a minute')
    expect(waitMessage(61)).toBe('Wait 2 minutes')
  })
})

describe('the Postgres store', () => {
  it('counts atomically across concurrent requests, and clears old windows', async () => {
    const store = postgresStore(db, 0)
    const limit: Limit = { name: 'concurrent', max: 1000, windowMs: 10 * MINUTE }
    const key = { limit, subject: 'same' }
    await Promise.all(Array.from({ length: 20 }, () => checkLimits(store, [key], T0)))
    const count = async () => (await db.query<{ count: number }>('SELECT sum(count)::int AS count FROM rate_limits')).rows[0].count
    expect(await count()).toBe(20)
    expect((await checkLimits(postgresStore(db, 0), [{ limit: { ...limit, max: 20 }, subject: 'same' }], T0)).ok).toBe(false)

    await checkLimits(postgresStore(db, 1), [{ limit, subject: 'later' }], new Date(T0.getTime() + 2 * 60 * MINUTE))
    expect(await count()).toBe(1)
  })
})

describe('limited endpoints', () => {
  const saved = Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v.max]))
  afterEach(() => {
    for (const [k, max] of Object.entries(saved)) LIMITS[k as keyof typeof LIMITS].max = max
    vi.unstubAllEnvs()
    signedIn = null
    ip = '198.51.100.1'
  })
  const household = () => vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
  const post = (path: string, from: string, init: { cookie?: string; body?: unknown } = {}) =>
    new NextRequest(`https://display.test${path}`, {
      method: 'POST',
      headers: { 'x-forwarded-for': from, ...(init.cookie ? { cookie: init.cookie } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  const expectTooMany = async (response: Response) => {
    expect(response.status).toBe(429)
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(await response.json()).toMatchObject({ retryAfter: Number(response.headers.get('retry-after')) })
  }

  it('limits new pairing codes per IP address', async () => {
    household()
    LIMITS.pairStartPerIp.max = 2
    expect((await start(post('/api/pair/start', '203.0.113.10'))).status).toBe(200)
    expect((await start(post('/api/pair/start', '203.0.113.10'))).status).toBe(200)
    await expectTooMany(await start(post('/api/pair/start', '203.0.113.10')))
    expect((await start(post('/api/pair/start', '203.0.113.11'))).status).toBe(200)
  })

  it('limits status checks per code, from any address', async () => {
    household()
    LIMITS.pairStatusPerCode.max = 2
    const nonce = newPairingNonce()
    const { code } = await createPairingCode(db, hashPairingNonce(nonce))
    const check = (from: string) => status(post('/api/pair/status', from, { cookie: `sd_pair=${nonce}`, body: { code } }))
    expect(await (await check('203.0.113.20')).json()).toEqual({ status: 'waiting' })
    expect(await (await check('203.0.113.21')).json()).toEqual({ status: 'waiting' })
    await expectTooMany(await check('203.0.113.22'))
  })

  it('limits approval attempts per code, so a code can’t be guessed even with the right one last', async () => {
    household()
    LIMITS.approvePerCode.max = 2
    signedIn = (await createHouseholdWithOwner(db, { name: 'H', googleSub: 'rl-1', email: 'o@example.com' })).householdId
    const nonce = hashPairingNonce(newPairingNonce())
    const { code } = await createPairingCode(db, nonce)
    const form = (c: string) => {
      const data = new FormData()
      data.set('code', c)
      data.set('name', 'Den')
      return data
    }
    const empty = { code: '', name: '', errors: {} }
    // Two wrong names use up the code's tries (each attempt counts).
    for (let i = 0; i < 2; i++) await approveTablet(empty, (() => { const d = form(code); d.set('name', ''); return d })())
    const refused = await approveTablet(empty, form(code))
    expect(refused.errors.code).toMatch(/^Too many tries\. Wait (a minute|\d+ minutes), then try again\.$/)
    expect(await listDevices(db, signedIn)).toHaveLength(0)
  })

  it('limits approval attempts per IP address across codes', async () => {
    household()
    LIMITS.approvePerIp.max = 3
    signedIn = (await createHouseholdWithOwner(db, { name: 'H', googleSub: 'rl-2', email: 'o@example.com' })).householdId
    ip = '203.0.113.30'
    const empty = { code: '', name: '', errors: {} }
    const attempt = (c: string) => {
      const data = new FormData()
      data.set('code', c)
      data.set('name', 'Den')
      return approveTablet(empty, data)
    }
    for (const c of ['AAAAAA', 'BBBBBB', 'CCCCCC']) expect((await attempt(c)).errors.code).toMatch(/didn’t match/)
    expect((await attempt('DDDDDD')).errors.code).toMatch(/^Too many tries/)
  })

  it('limits the Auth.js routes per IP address', async () => {
    household()
    LIMITS.authRoutesPerIp.max = 1
    const get = () => authGet(new NextRequest('https://display.test/api/auth/providers', { headers: { 'x-forwarded-for': '203.0.113.40' } }))
    expect((await get()).status).toBe(200)
    await expectTooMany(await get())
  })
})
