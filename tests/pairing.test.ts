import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { POST as start } from '@/app/api/pair/start/route'
import { POST as status } from '@/app/api/pair/status/route'
import { createHouseholdWithOwner } from '@/lib/db/entry'
import { addDevice } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import { approvePairingCode, createPairingCode, pairingStatus } from '@/lib/db/pairing'
import type { Db } from '@/lib/db/sql'
import { approvalUrl, formatPairingCode, normalizePairingCode, PAIR_COOKIE, PAIRING_ALPHABET, PAIRING_TTL_MS } from '@/lib/pairing'
import { generatePairingCode, hashPairingNonce, isPairingNonce, newPairingNonce } from '@/lib/pairingSecrets'
import { freshDb } from './helpers/pglite'

let db: Db
let close: () => Promise<void>

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())

const T0 = new Date('2026-12-01T12:00:00Z')
const later = (ms: number) => new Date(T0.getTime() + ms)
const tablet = () => hashPairingNonce(newPairingNonce())

async function aDevice(name = 'Kitchen tablet') {
  const owner = await createHouseholdWithOwner(db, { name: 'H', googleSub: `sub-${Math.random()}`, email: 'o@example.com' })
  return addDevice(db, owner.householdId, { name, tokenHash: Buffer.from(Math.random().toString()) })
}

describe('pairing codes', () => {
  it('are six characters with no look-alikes, and random', () => {
    for (const c of '01ILO') expect(PAIRING_ALPHABET).not.toContain(c)
    const codes = Array.from({ length: 200 }, () => generatePairingCode())
    for (const code of codes) expect(code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/)
    expect(new Set(codes).size).toBeGreaterThan(195)
    expect(generatePairingCode((max) => max - 1)).toBe('ZZZZZZ')
  })

  it('are read case-insensitively, with or without the hyphen', () => {
    expect(formatPairingCode('K7P4QD')).toBe('K7P-4QD')
    for (const typed of ['K7P-4QD', 'k7p4qd', ' k7p 4qd ', 'K7P-4qd']) expect(normalizePairingCode(typed), typed).toBe('K7P4QD')
    for (const bad of ['', 'K7P4Q', 'K7P4QDX', 'K7P-4Q0', 'O7P4QD', 'K7P4Q!']) expect(normalizePairingCode(bad), bad).toBeNull()
    expect(approvalUrl('https://display.test', 'K7P4QD')).toBe('https://display.test/pair/approve?code=K7P4QD')
  })

  it('tie each tablet to a random nonce, stored only as a hash', async () => {
    const nonce = newPairingNonce()
    expect(isPairingNonce(nonce)).toBe(true)
    expect(isPairingNonce('short')).toBe(false)
    expect(isPairingNonce(undefined)).toBe(false)
    expect(newPairingNonce()).not.toBe(nonce)

    const { code } = await createPairingCode(db, hashPairingNonce(nonce), T0)
    const { rows } = await db.query<{ code_hash: Uint8Array; device_nonce: string }>('SELECT code_hash, device_nonce FROM pairing_codes')
    const stored = JSON.stringify(rows)
    expect(stored).not.toContain(code)
    expect(stored).not.toContain(nonce)
  })
})

describe('pairing status', () => {
  it('waits for ten minutes, then expires', async () => {
    const nonce = tablet()
    const { code, expiresAt } = await createPairingCode(db, nonce, T0)
    expect(expiresAt).toEqual(later(PAIRING_TTL_MS))
    expect(await pairingStatus(db, code, nonce, later(PAIRING_TTL_MS - 1000))).toBe('waiting')
    expect(await pairingStatus(db, code, nonce, later(PAIRING_TTL_MS))).toBe('expired')
  })

  it("reveals nothing about another tablet's code", async () => {
    const mine = tablet()
    const theirs = tablet()
    const { code } = await createPairingCode(db, theirs, T0)
    expect(await pairingStatus(db, code, mine, T0)).toBe('expired')
    expect(await pairingStatus(db, generatePairingCode(), mine, T0)).toBe('expired')
    expect(await pairingStatus(db, code, theirs, T0)).toBe('waiting')
  })

  it('gives a tablet one live code at a time', async () => {
    const nonce = tablet()
    const first = await createPairingCode(db, nonce, T0)
    const second = await createPairingCode(db, nonce, later(1000))
    expect(await pairingStatus(db, first.code, nonce, later(2000))).toBe('expired')
    expect(await pairingStatus(db, second.code, nonce, later(2000))).toBe('waiting')
    expect(await approvePairingCode(db, first.code, (await aDevice()).id, later(2000))).toBe(false)
  })

  it('reuses a code only after it expired unapproved', async () => {
    const same = () => 'ABCDEF'
    const a = tablet()
    await createPairingCode(db, a, T0, same)
    await expect(createPairingCode(db, tablet(), later(1000), same)).rejects.toThrow(/free pairing code/)
    const b = tablet()
    await createPairingCode(db, b, later(PAIRING_TTL_MS), same)
    expect(await pairingStatus(db, 'ABCDEF', a, later(PAIRING_TTL_MS))).toBe('expired')
    expect(await pairingStatus(db, 'ABCDEF', b, later(PAIRING_TTL_MS))).toBe('waiting')
  })
})

describe('approving a code', () => {
  it('works once, and only before it expires', async () => {
    const nonce = tablet()
    const { code } = await createPairingCode(db, nonce, T0)
    const device = await aDevice()
    expect(await approvePairingCode(db, code, device.id, later(1000))).toBe(true)
    expect(await pairingStatus(db, code, nonce, later(2000))).toBe('approved')
    expect(await approvePairingCode(db, code, (await aDevice()).id, later(3000))).toBe(false)

    const late = await createPairingCode(db, tablet(), T0)
    expect(await approvePairingCode(db, late.code, device.id, later(PAIRING_TTL_MS))).toBe(false)
    expect(await approvePairingCode(db, generatePairingCode(), device.id, T0)).toBe(false)
  })

  it('keeps an approved code from being handed to another tablet', async () => {
    const same = () => 'GHJKMN'
    const nonce = tablet()
    await createPairingCode(db, nonce, T0, same)
    await approvePairingCode(db, 'GHJKMN', (await aDevice()).id, later(1000))
    await expect(createPairingCode(db, tablet(), later(PAIRING_TTL_MS + 1000), same)).rejects.toThrow()
    expect(await pairingStatus(db, 'GHJKMN', nonce, later(PAIRING_TTL_MS + 1000))).toBe('approved')
  })
})

describe('pairing API', () => {
  afterEach(() => vi.unstubAllEnvs())
  const household = () => vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
  const post = (path: string, init: { cookie?: string; body?: unknown } = {}) =>
    new NextRequest(`https://display.test${path}`, {
      method: 'POST',
      headers: init.cookie ? { cookie: init.cookie } : {},
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })

  it('hands out a code bound to an HttpOnly nonce cookie, and answers only that tablet', async () => {
    household()
    const response = await start(post('/api/pair/start'))
    const { code, expiresAt } = await response.json()
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{3}-[2-9A-HJKMNP-Z]{3}$/)
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(PAIRING_TTL_MS - 60_000)
    expect(response.headers.get('cache-control')).toBe('no-store')

    const cookie = response.cookies.get(PAIR_COOKIE)!
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'strict', path: '/api/pair' })
    const sent = `${PAIR_COOKIE}=${cookie.value}`
    const check = async (init: Parameters<typeof post>[1]) => (await (await status(post('/api/pair/status', init))).json()).status

    expect(await check({ cookie: sent, body: { code } })).toBe('waiting')
    expect(await check({ cookie: sent, body: { code: code.toLowerCase().replace('-', '') } })).toBe('waiting')
    expect(await check({ body: { code } })).toBe('expired')
    expect(await check({ cookie: `${PAIR_COOKIE}=${newPairingNonce()}`, body: { code } })).toBe('expired')
    expect(await check({ cookie: sent, body: { code: 'nope' } })).toBe('expired')
    expect(await check({ cookie: sent })).toBe('expired')

    // Asking again keeps the tablet's nonce and replaces its code.
    const again = await start(post('/api/pair/start', { cookie: sent }))
    expect(again.cookies.get(PAIR_COOKIE)!.value).toBe(cookie.value)
    const next = (await again.json()).code
    expect(await check({ cookie: sent, body: { code } })).toBe(next === code ? 'waiting' : 'expired')
    expect(await check({ cookie: sent, body: { code: next } })).toBe('waiting')
  })

  it('does not exist in single-household mode', async () => {
    vi.stubEnv('DATABASE_URL', '')
    expect((await start(post('/api/pair/start'))).status).toBe(404)
    expect((await status(post('/api/pair/status', { body: { code: 'ABCDEF' } }))).status).toBe(404)
  })
})
