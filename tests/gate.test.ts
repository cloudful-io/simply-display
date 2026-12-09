import { encode } from 'next-auth/jwt'
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { tokenDigest } from '@/lib/auth'
import { householdConfigProblem, householdGate, HOUSEHOLD_HEADER, singleHouseholdGate, VIEWER_HEADER } from '@/lib/gate'
import { ownerHouseholdId, respond } from '@/lib/gateResponse'
import { proxy } from '@/proxy'

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv
const HOUSEHOLD = '0b6f6f2e-4a77-4c1e-9f6a-2d1f3b5c7e90'
const OTHER_HOUSEHOLD = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const SECRET = 'a'.repeat(48)
const TOKEN = 'b'.repeat(48)
const SIGN_IN_PATHS = ['/signin', '/api/auth/session', '/api/auth/callback/google', '/api/auth/signin/google', '/api/auth/signout']

describe('single-household gate', () => {
  it('has no owner sign-in at all', () => {
    for (const authMode of ['open', 'locked', 'misconfigured'] as const) {
      for (const pathname of [...SIGN_IN_PATHS, '/account']) {
        expect(singleHouseholdGate({ pathname, authMode, tokenValid: true }), `${authMode} ${pathname}`).toEqual({ action: 'not-found' })
      }
    }
  })

  it('keeps the token login as it was', () => {
    const locked = (pathname: string, tokenValid: boolean) => singleHouseholdGate({ pathname, authMode: 'locked', tokenValid })
    expect(locked('/', true)).toEqual({ action: 'allow' })
    expect(locked('/', false)).toEqual({ action: 'redirect', to: '/login' })
    expect(locked('/api/calendar', false)).toEqual({ action: 'unauthorized' })
    for (const pathname of ['/login', '/api/login', '/privacy', '/terms', '/icon.svg']) expect(locked(pathname, false)).toEqual({ action: 'allow' })
    expect(singleHouseholdGate({ pathname: '/', authMode: 'open', tokenValid: false })).toEqual({ action: 'allow' })
    expect(singleHouseholdGate({ pathname: '/', authMode: 'misconfigured', tokenValid: false }).action).toBe('unavailable')
    expect(singleHouseholdGate({ pathname: '/privacy', authMode: 'misconfigured', tokenValid: false })).toEqual({ action: 'allow' })
  })
})

describe('household gate', () => {
  const gate = (pathname: string, householdId: string | null = null, configProblem: string | null = null) =>
    householdGate({ pathname, householdId, configProblem })

  it('lets a signed-in owner in, carrying their household', () => {
    expect(gate('/', HOUSEHOLD)).toEqual({ action: 'allow', householdId: HOUSEHOLD, viewer: 'owner' })
    expect(gate('/account', HOUSEHOLD)).toEqual({ action: 'allow', householdId: HOUSEHOLD, viewer: 'owner' })
    expect(gate('/api/calendar', HOUSEHOLD)).toEqual({ action: 'allow', householdId: HOUSEHOLD, viewer: 'owner' })
  })

  it('sends an unpaired tablet to pairing, and everyone else to sign in', () => {
    expect(gate('/')).toEqual({ action: 'redirect', to: '/pair' })
    expect(gate('/account')).toEqual({ action: 'redirect', to: '/signin' })
    expect(gate('/api/calendar')).toEqual({ action: 'unauthorized' })
    expect(gate('/api/authx')).toEqual({ action: 'unauthorized' })
    expect(gate('/signinx')).toEqual({ action: 'redirect', to: '/signin' })
  })

  it('opens the sign-in pages, and skips /signin once signed in', () => {
    for (const pathname of SIGN_IN_PATHS) expect(gate(pathname), pathname).toEqual({ action: 'allow' })
    expect(gate('/signin', HOUSEHOLD)).toEqual({ action: 'redirect', to: '/account' })
    expect(gate('/api/auth/signout', HOUSEHOLD)).toEqual({ action: 'allow' })
  })

  it('opens only what an unpaired tablet needs to pair', () => {
    for (const pathname of ['/pair', '/api/pair/start', '/api/pair/status']) {
      expect(gate(pathname), pathname).toEqual({ action: 'allow' })
      expect(gate(pathname, null, 'missing').action, pathname).toBe('unavailable')
    }
    expect(gate('/pairx')).toEqual({ action: 'redirect', to: '/signin' })
    expect(gate('/pair/approve')).toEqual({ action: 'redirect', to: '/signin', returnHere: true })
    expect(gate('/api/pair/approve')).toEqual({ action: 'unauthorized' })
    expect(gate('/api/pairx')).toEqual({ action: 'unauthorized' })
  })

  it('retires the shared-token login', () => {
    expect(gate('/login')).toEqual({ action: 'redirect', to: '/signin' })
    expect(gate('/api/login')).toEqual({ action: 'not-found' })
  })

  it('keeps the legal pages public, even when sign-in is misconfigured', () => {
    for (const pathname of ['/privacy', '/terms', '/icon.svg', '/manifest.webmanifest']) {
      expect(gate(pathname, null, 'missing')).toEqual({ action: 'allow' })
    }
    expect(gate('/', HOUSEHOLD, 'Household mode needs AUTH_SECRET.')).toEqual({
      action: 'unavailable',
      message: 'Household mode needs AUTH_SECRET.',
    })
    expect(gate('/signin', null, 'missing').action).toBe('unavailable')
  })

  it('names the settings household mode is missing', () => {
    expect(householdConfigProblem(env({}))).toBe(
      'Household mode needs AUTH_SECRET (at least 32 characters), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.',
    )
    expect(householdConfigProblem(env({ AUTH_SECRET: 'short', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }))).toMatch(/AUTH_SECRET/)
    expect(householdConfigProblem(env({ AUTH_SECRET: SECRET, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }))).toBeNull()
  })
})

describe('owner session cookie', () => {
  async function requestWith(claims: Record<string, unknown>, opts: { secret?: string; https?: boolean; maxAge?: number } = {}) {
    const https = opts.https ?? false
    const cookie = https ? '__Secure-authjs.session-token' : 'authjs.session-token'
    const value = await encode({ token: claims, secret: opts.secret ?? SECRET, salt: cookie, maxAge: opts.maxAge })
    return new NextRequest(`${https ? 'https' : 'http'}://display.test/`, { headers: { cookie: `${cookie}=${value}` } })
  }

  afterEach(() => vi.unstubAllEnvs())

  it('reads the household from a valid session, over http and https', async () => {
    vi.stubEnv('AUTH_SECRET', SECRET)
    expect(await ownerHouseholdId(await requestWith({ householdId: HOUSEHOLD }))).toBe(HOUSEHOLD)
    expect(await ownerHouseholdId(await requestWith({ householdId: HOUSEHOLD }, { https: true }))).toBe(HOUSEHOLD)
  })

  it('ignores sessions it can’t trust', async () => {
    vi.stubEnv('AUTH_SECRET', SECRET)
    expect(await ownerHouseholdId(new NextRequest('http://display.test/'))).toBeNull()
    expect(await ownerHouseholdId(await requestWith({ householdId: HOUSEHOLD }, { secret: 'c'.repeat(48) }))).toBeNull()
    expect(await ownerHouseholdId(await requestWith({ householdId: 'not-a-uuid' }))).toBeNull()
    expect(await ownerHouseholdId(await requestWith({ email: 'x@example.com' }))).toBeNull()
    expect(await ownerHouseholdId(await requestWith({ householdId: HOUSEHOLD }, { maxAge: -60 }))).toBeNull()
    const tampered = new NextRequest('http://display.test/', { headers: { cookie: 'authjs.session-token=abc.def.ghi' } })
    expect(await ownerHouseholdId(tampered)).toBeNull()
  })
})

describe('proxy', () => {
  /** The request headers the proxy forwards to pages and routes. */
  const forwarded = (response: Response) => {
    const names = (response.headers.get('x-middleware-override-headers') ?? '').split(',').filter(Boolean)
    return Object.fromEntries(names.map((n) => [n, response.headers.get(`x-middleware-request-${n}`)]))
  }

  afterEach(() => vi.unstubAllEnvs())

  it('drops a household header sent by the browser', async () => {
    vi.stubEnv('DATABASE_URL', '')
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('ACCESS_TOKEN', '')
    const response = await proxy(
      new NextRequest('http://display.test/', { headers: { [HOUSEHOLD_HEADER]: OTHER_HOUSEHOLD, [VIEWER_HEADER]: 'owner' } }),
    )
    expect(forwarded(response)[HOUSEHOLD_HEADER]).toBeUndefined()
    expect(forwarded(response)[VIEWER_HEADER]).toBeUndefined()
  })

  it('in single-household mode, hides sign-in and keeps the token login', async () => {
    vi.stubEnv('DATABASE_URL', '')
    vi.stubEnv('ACCESS_TOKEN', TOKEN)
    expect((await proxy(new NextRequest('http://display.test/signin'))).status).toBe(404)
    expect((await proxy(new NextRequest('http://display.test/api/auth/session'))).status).toBe(404)
    for (const path of ['/pair', '/pair/approve', '/api/pair/start', '/api/pair/status']) {
      expect((await proxy(new NextRequest(`http://display.test${path}`))).status, path).toBe(404)
    }
    expect((await proxy(new NextRequest('http://display.test/'))).headers.get('location')).toBe('http://display.test/login')
    const signedIn = new NextRequest('http://display.test/', { headers: { cookie: `sd_auth=${await tokenDigest(TOKEN)}` } })
    expect((await proxy(signedIn)).headers.get('x-middleware-next')).toBe('1')
  })

  it("in household mode, passes the owner's household on, replacing a spoofed one", async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    vi.stubEnv('AUTH_SECRET', SECRET)
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret')
    const value = await encode({ token: { householdId: HOUSEHOLD }, secret: SECRET, salt: 'authjs.session-token' })
    const request = new NextRequest('http://display.test/', {
      headers: { cookie: `authjs.session-token=${value}`, [HOUSEHOLD_HEADER]: OTHER_HOUSEHOLD, [VIEWER_HEADER]: 'device' },
    })
    expect(forwarded(await proxy(request))[HOUSEHOLD_HEADER]).toBe(HOUSEHOLD)
    expect(forwarded(await proxy(request))[VIEWER_HEADER]).toBe('owner')
    expect((await proxy(new NextRequest('http://display.test/'))).headers.get('location')).toBe('http://display.test/pair')
    expect((await proxy(new NextRequest('http://display.test/account'))).headers.get('location')).toBe('http://display.test/signin')
    expect((await proxy(new NextRequest('http://display.test/pair'))).headers.get('x-middleware-next')).toBe('1')
    expect((await proxy(new NextRequest('http://display.test/api/photos'))).status).toBe(401)
    vi.stubEnv('AUTH_SECRET', '')
    expect((await proxy(new NextRequest('http://display.test/'))).status).toBe(503)
  })
})

describe('respond', () => {
  it('turns decisions into responses', async () => {
    const request = new NextRequest('http://display.test/x')
    expect(respond(request, { action: 'redirect', to: '/signin' }).headers.get('location')).toBe('http://display.test/signin')
    expect(respond(request, { action: 'unauthorized' }).status).toBe(401)
    expect(respond(request, { action: 'not-found' }).status).toBe(404)
    const unavailable = respond(request, { action: 'unavailable', message: 'nope' })
    expect([unavailable.status, await unavailable.text()]).toEqual([503, 'nope'])
  })
})
