import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { removeTablet, renameTablet } from '@/app/devices/actions'
import { approveTablet } from '@/app/pair/approve/actions'
import { createHouseholdWithOwner, findDeviceByTokenHash } from '@/lib/db/entry'
import { addDevice, listDevices } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import { approvePairing, createPairingCode, pairingStatus } from '@/lib/db/pairing'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { checkDeviceName, CODE_DIDNT_MATCH, MAX_DEVICE_NAME } from '@/lib/devices'
import { householdGate, signInReturnPath, singleHouseholdGate } from '@/lib/gate'
import { respond } from '@/lib/gateResponse'
import { formatPairingCode, PAIRING_TTL_MS } from '@/lib/pairing'
import { hashPairingNonce, newPairingNonce } from '@/lib/pairingSecrets'
import { freshDb } from './helpers/pglite'

let db: Db
let close: () => Promise<void>
let signedIn: HouseholdId | null = null

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))
vi.mock('@/lib/household', () => ({ currentHouseholdId: () => Promise.resolve(signedIn) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': '203.0.113.7' })) }))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())

let households = 0
const aHousehold = async () =>
  (await createHouseholdWithOwner(db, { name: `H${++households}`, googleSub: `sub-${households}`, email: 'o@example.com' })).householdId

/** A tablet waiting on /pair: its nonce hash and code. */
async function aWaitingTablet(now = new Date()) {
  const nonce = hashPairingNonce(newPairingNonce())
  const { code } = await createPairingCode(db, nonce, now)
  return { nonce, code }
}

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}

describe('device names', () => {
  it('are trimmed, and must be present, short and printable', () => {
    expect(checkDeviceName('  Kitchen   tablet ')).toEqual({ ok: true, name: 'Kitchen tablet' })
    expect(checkDeviceName('Küche 🍳')).toEqual({ ok: true, name: 'Küche 🍳' })
    expect(checkDeviceName('   ')).toMatchObject({ ok: false, error: expect.stringMatching(/Give the tablet a name/) })
    expect(checkDeviceName('x'.repeat(MAX_DEVICE_NAME)).ok).toBe(true)
    expect(checkDeviceName('x'.repeat(MAX_DEVICE_NAME + 1))).toMatchObject({ ok: false, error: `Use up to ${MAX_DEVICE_NAME} characters.` })
    expect(checkDeviceName('Bad\u0007name').ok).toBe(false)
  })
})

describe('approving a pairing', () => {
  it('creates the device in the owner’s household and tells the waiting tablet', async () => {
    const household = await aHousehold()
    const tablet = await aWaitingTablet()
    const device = await approvePairing(db, household, { code: tablet.code, name: 'Kitchen tablet' })
    expect(device).toMatchObject({ name: 'Kitchen tablet', lastSeenAt: null, revokedAt: null })
    expect((await listDevices(db, household)).map((d) => d.id)).toEqual([device!.id])
    expect(await pairingStatus(db, tablet.code, tablet.nonce)).toBe('approved')
  })

  it('creates nothing for a wrong, expired or used code', async () => {
    const household = await aHousehold()
    expect(await approvePairing(db, household, { code: 'ZZZZZZ', name: 'A' })).toBeNull()

    const T0 = new Date('2026-12-01T12:00:00Z')
    const old = await aWaitingTablet(T0)
    expect(await approvePairing(db, household, { code: old.code, name: 'A' }, new Date(T0.getTime() + PAIRING_TTL_MS))).toBeNull()

    const tablet = await aWaitingTablet()
    expect(await approvePairing(db, household, { code: tablet.code, name: 'First' })).not.toBeNull()
    expect(await approvePairing(db, await aHousehold(), { code: tablet.code, name: 'Second' })).toBeNull()

    expect((await listDevices(db, household)).map((d) => d.name)).toEqual(['First'])
  })
})

describe('the approval page’s action', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    signedIn = null
  })
  const empty = { code: '', name: '', errors: {} }

  it('pairs the tablet from a typed code, in any case, with or without the hyphen', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    signedIn = await aHousehold()
    const tablet = await aWaitingTablet()
    const typed = formatPairingCode(tablet.code).toLowerCase()
    expect(await approveTablet(empty, form({ code: typed, name: ' Hall tablet ' }))).toEqual({ ...empty, paired: 'Hall tablet' })
    expect(await pairingStatus(db, tablet.code, tablet.nonce)).toBe('approved')
  })

  it('says “That code didn’t match” for a wrong, malformed or used code, keeping what was typed', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    signedIn = await aHousehold()
    for (const code of ['ZZZ-ZZZ', 'nope', '']) {
      expect(await approveTablet(empty, form({ code, name: 'Den' })), code).toEqual({ code, name: 'Den', errors: { code: CODE_DIDNT_MATCH } })
    }
    const tablet = await aWaitingTablet()
    await approveTablet(empty, form({ code: tablet.code, name: 'Den' }))
    expect((await approveTablet(empty, form({ code: tablet.code, name: 'Den' }))).errors).toEqual({ code: CODE_DIDNT_MATCH })
    expect(await listDevices(db, signedIn)).toHaveLength(1)
  })

  it('asks for a name before using up the code', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    signedIn = await aHousehold()
    const tablet = await aWaitingTablet()
    const result = await approveTablet(empty, form({ code: tablet.code, name: '  ' }))
    expect(result.errors.name).toMatch(/Give the tablet a name/)
    expect(await pairingStatus(db, tablet.code, tablet.nonce)).toBe('waiting')
  })
})

describe('the Devices page’s actions', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    signedIn = null
  })

  it('renames and removes only the owner’s own tablets', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    const mine = await aHousehold()
    const theirs = await aHousehold()
    const myTablet = await addDevice(db, mine, { name: 'Kitchen', tokenHash: Buffer.from('mine') })
    const theirTablet = await addDevice(db, theirs, { name: 'Theirs', tokenHash: Buffer.from('theirs') })
    signedIn = mine

    expect(await renameTablet({ name: 'Kitchen' }, form({ id: myTablet.id, name: ' Hall ' }))).toEqual({ name: 'Hall', saved: true })
    expect((await renameTablet({ name: 'Hall' }, form({ id: myTablet.id, name: '' }))).error).toMatch(/Give the tablet a name/)
    expect((await renameTablet({ name: '' }, form({ id: theirTablet.id, name: 'Mine now' }))).error).toMatch(/isn’t in your household/)
    expect((await renameTablet({ name: '' }, form({ id: 'not-a-uuid', name: 'x' }))).error).toMatch(/isn’t in your household/)

    await removeTablet(form({ id: theirTablet.id }))
    expect((await listDevices(db, theirs))[0]).toMatchObject({ name: 'Theirs', revokedAt: null })
    expect((await listDevices(db, mine))[0].name).toBe('Hall')
  })

  it('removing a tablet takes effect on its next request', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    signedIn = await aHousehold()
    const tokenHash = Buffer.from('kitchen-token-hash')
    const tablet = await addDevice(db, signedIn, { name: 'Kitchen', tokenHash })
    expect(await findDeviceByTokenHash(db, tokenHash)).toMatchObject({ deviceId: tablet.id })
    await removeTablet(form({ id: tablet.id }))
    expect(await findDeviceByTokenHash(db, tokenHash)).toBeNull()
    expect((await listDevices(db, signedIn))[0].revokedAt).not.toBeNull()
  })
})

describe('reaching the approval page', () => {
  const HOUSEHOLD = '0b6f6f2e-4a77-4c1e-9f6a-2d1f3b5c7e90'

  it('sends a signed-out owner to sign in, and back to the page with its code', () => {
    const decision = householdGate({ pathname: '/pair/approve', configProblem: null, householdId: null })
    expect(decision).toEqual({ action: 'redirect', to: '/signin', returnHere: true })
    const response = respond(new NextRequest('https://display.test/pair/approve?code=K7P4QD'), decision)
    expect(response.headers.get('location')).toBe('https://display.test/signin?next=%2Fpair%2Fapprove%3Fcode%3DK7P4QD')
    expect(householdGate({ pathname: '/pair/approve', configProblem: null, householdId: HOUSEHOLD })).toEqual({
      action: 'allow',
      householdId: HOUSEHOLD,
      viewer: 'owner',
    })
  })

  it('returns only to the approval page after sign-in', () => {
    expect(signInReturnPath('/pair/approve?code=K7P4QD')).toBe('/pair/approve?code=K7P4QD')
    expect(signInReturnPath('/pair/approve')).toBe('/pair/approve')
    for (const next of [undefined, '', '/settings', 'https://evil.test/pair/approve', '//evil.test', '/pair/approve?code=x&next=//evil.test']) {
      expect(signInReturnPath(next), String(next)).toBe('/account')
    }
  })

  it('keeps the Devices page for signed-in owners in household mode', () => {
    expect(householdGate({ pathname: '/devices', configProblem: null, householdId: null })).toEqual({ action: 'redirect', to: '/signin' })
    expect(singleHouseholdGate({ pathname: '/devices', authMode: 'open', tokenValid: false })).toEqual({ action: 'not-found' })
    expect(singleHouseholdGate({ pathname: '/pair/approve', authMode: 'open', tokenValid: false })).toEqual({ action: 'not-found' })
  })
})
