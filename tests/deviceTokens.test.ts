import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as status } from '@/app/api/pair/status/route'
import { authenticateDevice, createHouseholdWithOwner } from '@/lib/db/entry'
import { listDevices, revokeDevice, updateHouseholdSettings } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import { approvePairing, claimPairing, createPairingCode } from '@/lib/db/pairing'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { DEVICE_COOKIE, LAST_SEEN_EVERY_MS, RESEND_AFTER_MS, ROTATE_AFTER_MS, ROTATION_GRACE_MS } from '@/lib/deviceToken'
import { householdGate, HOUSEHOLD_HEADER, VIEWER_HEADER } from '@/lib/gate'
import { currentFamilyMembers } from '@/lib/householdConfig'
import { PAIR_COOKIE } from '@/lib/pairing'
import { hashPairingNonce, newPairingNonce } from '@/lib/pairingSecrets'
import { proxy } from '@/proxy'
import { freshDb } from './helpers/pglite'

let db: Db
let close: () => Promise<void>
let requestHeaders = new Headers()

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(requestHeaders) }))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())

let households = 0
const aHousehold = async () =>
  (await createHouseholdWithOwner(db, { name: `H${++households}`, googleSub: `dt-${households}`, email: 'o@example.com' })).householdId

/** A tablet that went through pairing: approved by `household`, token picked up at `now`. */
async function aPairedTablet(household: HouseholdId, now = new Date()) {
  const nonce = hashPairingNonce(newPairingNonce())
  const { code } = await createPairingCode(db, nonce, now)
  const device = await approvePairing(db, household, { code, name: 'Tablet' }, now)
  const claimed = await claimPairing(db, code, nonce, now)
  return { deviceId: device!.id, token: claimed!.token }
}

const T0 = new Date('2026-12-01T12:00:00Z')
const at = (ms: number) => new Date(T0.getTime() + ms)
const DAY = 24 * 60 * 60 * 1000

describe('the gate with device tokens', () => {
  const A = '0b6f6f2e-4a77-4c1e-9f6a-2d1f3b5c7e90'
  const B = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
  const gate = (pathname: string, device: string | null, owner: string | null = null) =>
    householdGate({ pathname, configProblem: null, householdId: owner, deviceHouseholdId: device })

  it("lets a paired tablet into the display and its APIs, carrying its household", () => {
    for (const pathname of ['/', '/api/calendar', '/api/lists', '/api/lists/status', '/api/photos']) {
      expect(gate(pathname, A), pathname).toEqual({ action: 'allow', householdId: A, viewer: 'device' })
    }
  })

  it("never opens the owner's pages to a tablet", () => {
    for (const pathname of ['/account', '/settings', '/devices', '/pair/approve']) {
      expect(gate(pathname, A).action, pathname).toBe('redirect')
      expect(gate(pathname, A), pathname).not.toHaveProperty('householdId')
    }
    expect(gate('/api/pair/approve', A)).toEqual({ action: 'unauthorized' })
  })

  it('sends a paired tablet from /pair back to the display, and prefers an owner session', () => {
    expect(gate('/pair', A)).toEqual({ action: 'redirect', to: '/' })
    expect(gate('/pair', null)).toEqual({ action: 'allow' })
    expect(gate('/', A, B)).toEqual({ action: 'allow', householdId: B, viewer: 'owner' })
    expect(gate('/settings', A, B)).toEqual({ action: 'allow', householdId: B, viewer: 'owner' })
  })
})

describe('picking up the device token', () => {
  afterEach(() => vi.unstubAllEnvs())
  const check = (code: string, nonce: string) =>
    status(
      new NextRequest('https://display.test/api/pair/status', {
        method: 'POST',
        headers: { cookie: `${PAIR_COOKIE}=${nonce}` },
        body: JSON.stringify({ code }),
      }),
    )

  it('sends the token once, as a Secure HttpOnly SameSite=Lax cookie, storing only its hash', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    const household = await aHousehold()
    const nonce = newPairingNonce()
    const { code } = await createPairingCode(db, hashPairingNonce(nonce))
    expect(await (await check(code, nonce)).json()).toEqual({ status: 'waiting' })
    await approvePairing(db, household, { code, name: 'Kitchen' })

    const response = await check(code, nonce)
    expect(await response.json()).toEqual({ status: 'approved' })
    const cookie = response.cookies.get(DEVICE_COOKIE)!
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' })
    expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await authenticateDevice(db, cookie.value)).toMatchObject({ householdId: household, name: 'Kitchen' })
    const { rows } = await db.query('SELECT * FROM devices WHERE household_id = $1', [household])
    expect(JSON.stringify(rows)).not.toContain(cookie.value)

    // The code is used up: asking again gets no second token.
    const again = await check(code, nonce)
    expect(await again.json()).toEqual({ status: 'expired' })
    expect(again.cookies.get(DEVICE_COOKIE)).toBeUndefined()
  })

  it('gives no token if the device was removed before the tablet picked it up', async () => {
    const household = await aHousehold()
    const nonce = hashPairingNonce(newPairingNonce())
    const { code } = await createPairingCode(db, nonce)
    const device = await approvePairing(db, household, { code, name: 'Gone' })
    await revokeDevice(db, household, device!.id)
    expect(await claimPairing(db, code, nonce)).toBeNull()
  })

  it("can't be picked up by another tablet", async () => {
    const household = await aHousehold()
    const nonce = hashPairingNonce(newPairingNonce())
    const { code } = await createPairingCode(db, nonce)
    await approvePairing(db, household, { code, name: 'Mine' })
    expect(await claimPairing(db, code, hashPairingNonce(newPairingNonce()))).toBeNull()
    expect(await claimPairing(db, code, nonce)).not.toBeNull()
  })
})

describe('device tokens over time', () => {
  it('are refused once the device is removed', async () => {
    const household = await aHousehold()
    const tablet = await aPairedTablet(household, T0)
    expect(await authenticateDevice(db, tablet.token, at(1000))).toMatchObject({ deviceId: tablet.deviceId })
    await revokeDevice(db, household, tablet.deviceId)
    expect(await authenticateDevice(db, tablet.token, at(2000))).toBeNull()
  })

  it('rotate after 30 days, keeping the old token for 24 hours', async () => {
    const tablet = await aPairedTablet(await aHousehold(), T0)
    expect((await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS - 1000)))?.newToken).toBeUndefined()

    const rotated = await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS))
    const next = rotated!.newToken!
    expect(next).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(next).not.toBe(tablet.token)
    expect(await authenticateDevice(db, next, at(ROTATE_AFTER_MS + 1000))).toMatchObject({ deviceId: tablet.deviceId })
    expect((await authenticateDevice(db, next, at(ROTATE_AFTER_MS + 1000)))?.newToken).toBeUndefined()

    // Sent alongside the rotating request: let through, no second rotation.
    const sibling = await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS + 1000))
    expect(sibling).toMatchObject({ deviceId: tablet.deviceId })
    expect(sibling?.newToken).toBeUndefined()

    // After the grace period the old token is refused; the new one keeps working.
    expect(await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS + ROTATION_GRACE_MS))).toBeNull()
    expect(await authenticateDevice(db, next, at(ROTATE_AFTER_MS + ROTATION_GRACE_MS))).not.toBeNull()
  })

  it('give a tablet that missed its new token a fresh one, within the grace period', async () => {
    const tablet = await aPairedTablet(await aHousehold(), T0)
    const lost = (await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS)))!.newToken!
    const resent = await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS + RESEND_AFTER_MS))
    const fresh = resent!.newToken!
    expect(fresh).not.toBe(lost)
    expect(await authenticateDevice(db, lost, at(ROTATE_AFTER_MS + RESEND_AFTER_MS + 1000))).toBeNull()
    expect(await authenticateDevice(db, fresh, at(ROTATE_AFTER_MS + RESEND_AFTER_MS + 1000))).not.toBeNull()
    // The grace period still runs from the first rotation.
    expect(await authenticateDevice(db, tablet.token, at(ROTATE_AFTER_MS + ROTATION_GRACE_MS))).toBeNull()
  })

  it('record when the device was last seen, at most once an hour', async () => {
    const household = await aHousehold()
    const tablet = await aPairedTablet(household, T0)
    const lastSeen = async () => (await listDevices(db, household))[0].lastSeenAt
    expect(await lastSeen()).toBeNull()
    await authenticateDevice(db, tablet.token, at(1000))
    expect(await lastSeen()).toEqual(at(1000))
    await authenticateDevice(db, tablet.token, at(LAST_SEEN_EVERY_MS))
    expect(await lastSeen()).toEqual(at(1000))
    await authenticateDevice(db, tablet.token, at(LAST_SEEN_EVERY_MS + 1000))
    expect(await lastSeen()).toEqual(at(LAST_SEEN_EVERY_MS + 1000))
  })
})

describe('the proxy with device tokens', () => {
  const SECRET = 'a'.repeat(48)
  const forwarded = (response: Response) => {
    const names = (response.headers.get('x-middleware-override-headers') ?? '').split(',').filter(Boolean)
    return Object.fromEntries(names.map((n) => [n, response.headers.get(`x-middleware-request-${n}`)]))
  }
  const get = (path: string, token?: string, extra: Record<string, string> = {}) =>
    proxy(new NextRequest(`https://display.test${path}`, { headers: { ...(token ? { cookie: `${DEVICE_COOKIE}=${token}` } : {}), ...extra } }))

  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    vi.stubEnv('AUTH_SECRET', SECRET)
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    requestHeaders = new Headers()
  })

  it('lets a paired tablet in, and sends a removed one back to pairing', async () => {
    const household = await aHousehold()
    const tablet = await aPairedTablet(household)
    for (const path of ['/', '/api/calendar', '/api/photos']) {
      const response = await get(path, tablet.token)
      expect(response.headers.get('x-middleware-next'), path).toBe('1')
      expect(forwarded(response)[HOUSEHOLD_HEADER], path).toBe(household)
      expect(forwarded(response)[VIEWER_HEADER], path).toBe('device')
    }
    expect((await get('/settings', tablet.token)).headers.get('location')).toBe('https://display.test/signin')
    expect((await get('/pair', tablet.token)).headers.get('location')).toBe('https://display.test/')

    await revokeDevice(db, household, tablet.deviceId)
    const page = await get('/', tablet.token)
    expect(page.headers.get('location')).toBe('https://display.test/pair')
    expect(page.headers.get('set-cookie')).toMatch(new RegExp(`${DEVICE_COOKIE}=;`))
    expect((await get('/api/calendar', tablet.token)).status).toBe(401)
    expect((await get('/', 'not-a-token')).headers.get('location')).toBe('https://display.test/pair')
    // Once its cookie is cleared it would see the homepage, so the display's 401 reload goes to /pair.
    const home = await get('/')
    expect(home.headers.get('x-middleware-next')).toBe('1')
    expect(forwarded(home)[HOUSEHOLD_HEADER]).toBeUndefined()
  })

  it('sends a rotated token back on the response', async () => {
    const tablet = await aPairedTablet(await aHousehold(), new Date(Date.now() - ROTATE_AFTER_MS - DAY))
    const response = await get('/api/calendar', tablet.token)
    expect(response.headers.get('x-middleware-next')).toBe('1')
    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(new RegExp(`^${DEVICE_COOKIE}=[A-Za-z0-9_-]{43};`))
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Secure/i)
    expect(cookie).toMatch(/SameSite=lax/i)
  })

  it("keeps two households' tablets apart, whatever header they send", async () => {
    const a = await aHousehold()
    const b = await aHousehold()
    await updateHouseholdSettings(db, a, { members: [{ name: 'Ana', nicknames: [] }] })
    await updateHouseholdSettings(db, b, { members: [{ name: 'Bo', nicknames: [] }] })
    const tabletA = await aPairedTablet(a)
    const tabletB = await aPairedTablet(b)

    for (const [tablet, own, other, member] of [
      [tabletA, a, b, 'Ana'],
      [tabletB, b, a, 'Bo'],
    ] as const) {
      const response = await get('/api/calendar', tablet.token, { [HOUSEHOLD_HEADER]: other })
      const headers = forwarded(response)
      expect(headers[HOUSEHOLD_HEADER]).toBe(own)
      // What the calendar route reads for this request: only this household's members.
      requestHeaders = new Headers({ [HOUSEHOLD_HEADER]: headers[HOUSEHOLD_HEADER]! })
      expect((await currentFamilyMembers()).map((m) => m.name)).toEqual([member])
    }
  })
})
