import { encode } from 'next-auth/jwt'
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { householdConfigProblem, householdGate, HOUSEHOLD_HEADER, VIEWER_HEADER } from '@/lib/gate'
import { ownerHouseholdId, respond } from '@/lib/gateResponse'
import { proxy } from '@/proxy'

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv
const HOUSEHOLD = '0b6f6f2e-4a77-4c1e-9f6a-2d1f3b5c7e90'
const OTHER_HOUSEHOLD = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const SECRET = 'a'.repeat(48)
const SIGN_IN_PATHS = ['/signin', '/api/auth/session', '/api/auth/callback/google', '/api/auth/signin/google', '/api/auth/signout']

describe('household gate', () => {
  const gate = (pathname: string, householdId: string | null = null, configProblem: string | null = null) =>
    householdGate({ pathname, householdId, configProblem })

  it('lets a signed-in owner in, carrying their household', () => {
    expect(gate('/', HOUSEHOLD)).toEqual({ action: 'allow', householdId: HOUSEHOLD, viewer: 'owner' })
    expect(gate('/account', HOUSEHOLD)).toEqual({ action: 'allow', householdId: HOUSEHOLD, viewer: 'owner' })
    expect(gate('/api/calendar', HOUSEHOLD)).toEqual({ action: 'allow', householdId: HOUSEHOLD, viewer: 'owner' })
  })

  it('shows visitors the homepage, sends a removed tablet to pairing, and everyone else to sign in', () => {
    expect(gate('/')).toEqual({ action: 'allow' })
    expect(householdGate({ pathname: '/', householdId: null, configProblem: null, staleDevice: true })).toEqual({
      action: 'redirect',
      to: '/pair',
    })
    expect(gate('/account')).toEqual({ action: 'redirect', to: '/signin' })
    expect(gate('/api/calendar')).toEqual({ action: 'unauthorized' })
    expect(gate('/api/lists')).toEqual({ action: 'unauthorized' })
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

  it('serves the home-screen icons to everyone, and nothing else in their folder', () => {
    for (const pathname of ['/apple-icon.png', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png']) {
      expect(gate(pathname)).toEqual({ action: 'allow' })
      expect(gate(pathname, null, 'missing')).toEqual({ action: 'allow' })
    }
    for (const pathname of ['/icons', '/icons/', '/icons/other.png', '/apple-icon.png/x']) {
      expect(gate(pathname).action, pathname).toBe('redirect')
    }
  })

  it('opens the tablet setup guide to everyone, matched exactly', () => {
    expect(gate('/tablet-setup')).toEqual({ action: 'allow' })
    expect(gate('/tablet-setup', HOUSEHOLD)).toEqual({ action: 'allow' })
    expect(gate('/tablet-setup', null, 'missing')).toEqual({ action: 'allow' })
    for (const pathname of ['/tablet-setup/', '/tablet-setup/x', '/Tablet-setup']) {
      expect(gate(pathname).action, pathname).toBe('redirect')
    }
  })

  it('serves the homepage demo clip and its poster to anyone, and nothing else in its folder', () => {
    for (const pathname of ['/demo/simply-display.webm', '/demo/simply-display-poster.jpg']) {
      expect(gate(pathname)).toEqual({ action: 'allow' })
      expect(gate(pathname, null, 'missing')).toEqual({ action: 'allow' })
    }
    for (const pathname of ['/demo', '/demo/', '/demo/other.webm', '/demo/simply-display.webm/x']) {
      expect(gate(pathname).action, pathname).toBe('redirect')
    }
  })

  it('sends a tablet still opening the retired token login to the display', () => {
    expect(gate('/login')).toEqual({ action: 'redirect', to: '/' })
    expect(gate('/api/login')).toEqual({ action: 'unauthorized' })
  })

  it('keeps the legal pages public, even when sign-in is misconfigured', () => {
    for (const pathname of ['/privacy', '/terms', '/icon.svg', '/manifest.webmanifest', '/favicon.ico']) {
      expect(gate(pathname, null, 'missing')).toEqual({ action: 'allow' })
    }
    // Matched exactly, so a route can't become public by its name.
    for (const pathname of ['/about', '/privacy/x', '/privacy/', '/terms.json', '/Privacy', '/icon.svgx']) {
      expect(gate(pathname).action, pathname).toBe('redirect')
    }
    // The homepage needs no database, so it stays open (without a household).
    expect(gate('/', HOUSEHOLD, 'missing')).toEqual({ action: 'allow' })
    expect(gate('/account', HOUSEHOLD, 'Simply Display needs AUTH_SECRET.')).toEqual({
      action: 'unavailable',
      message: 'Simply Display needs AUTH_SECRET.',
    })
    expect(gate('/signin', null, 'missing').action).toBe('unavailable')
  })

  it('names the settings that are missing', () => {
    expect(householdConfigProblem(env({}))).toBe(
      'Simply Display needs DATABASE_URL, AUTH_SECRET (at least 32 characters), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.',
    )
    const complete = { DATABASE_URL: 'postgres://localhost/simply', AUTH_SECRET: SECRET, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }
    expect(householdConfigProblem(env({ ...complete, AUTH_SECRET: 'short' }))).toMatch(/AUTH_SECRET/)
    expect(householdConfigProblem(env({ ...complete, DATABASE_URL: '  ' }))).toBe('Simply Display needs DATABASE_URL.')
    expect(householdConfigProblem(env(complete))).toBeNull()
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

  function configured() {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    vi.stubEnv('AUTH_SECRET', SECRET)
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret')
  }

  it('drops a household header sent by the browser', async () => {
    configured()
    const response = await proxy(
      new NextRequest('http://display.test/privacy', { headers: { [HOUSEHOLD_HEADER]: OTHER_HOUSEHOLD, [VIEWER_HEADER]: 'owner' } }),
    )
    expect(response.headers.get('x-middleware-next')).toBe('1')
    expect(forwarded(response)[HOUSEHOLD_HEADER]).toBeUndefined()
    expect(forwarded(response)[VIEWER_HEADER]).toBeUndefined()
  })

  it('without a database, answers 503 but keeps the homepage and legal pages open', async () => {
    configured()
    vi.stubEnv('DATABASE_URL', '')
    const response = await proxy(new NextRequest('http://display.test/settings'))
    expect([response.status, await response.text()]).toEqual([503, 'Simply Display needs DATABASE_URL.'])
    expect((await proxy(new NextRequest('http://display.test/privacy'))).headers.get('x-middleware-next')).toBe('1')
    const home = await proxy(new NextRequest('http://display.test/'))
    expect(home.headers.get('x-middleware-next')).toBe('1')
    expect(forwarded(home)[HOUSEHOLD_HEADER]).toBeUndefined()
  })

  it("passes the owner's household on, replacing a spoofed one", async () => {
    configured()
    const value = await encode({ token: { householdId: HOUSEHOLD }, secret: SECRET, salt: 'authjs.session-token' })
    const request = new NextRequest('http://display.test/', {
      headers: { cookie: `authjs.session-token=${value}`, [HOUSEHOLD_HEADER]: OTHER_HOUSEHOLD, [VIEWER_HEADER]: 'device' },
    })
    expect(forwarded(await proxy(request))[HOUSEHOLD_HEADER]).toBe(HOUSEHOLD)
    expect(forwarded(await proxy(request))[VIEWER_HEADER]).toBe('owner')
    // Signed out, `/` is the homepage, and a spoofed household header is still dropped.
    const visitor = await proxy(new NextRequest('http://display.test/', { headers: { [HOUSEHOLD_HEADER]: OTHER_HOUSEHOLD, [VIEWER_HEADER]: 'owner' } }))
    expect(visitor.headers.get('x-middleware-next')).toBe('1')
    expect(forwarded(visitor)[HOUSEHOLD_HEADER]).toBeUndefined()
    expect(forwarded(visitor)[VIEWER_HEADER]).toBeUndefined()
    expect((await proxy(new NextRequest('http://display.test/account'))).headers.get('location')).toBe('http://display.test/signin')
    expect((await proxy(new NextRequest('http://display.test/pair'))).headers.get('x-middleware-next')).toBe('1')
    expect((await proxy(new NextRequest('http://display.test/api/photos'))).status).toBe(401)
    vi.stubEnv('AUTH_SECRET', '')
    expect((await proxy(new NextRequest('http://display.test/settings'))).status).toBe(503)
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
