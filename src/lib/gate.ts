/**
 * What the proxy does with a request, as pure decisions so both modes can be unit-tested.
 * `src/proxy.ts` gathers the inputs (mode, cookies, session) and turns the decision into a response.
 */
import { isPublicPath, MIN_TOKEN_LENGTH, type AuthMode } from './auth'

export type GateDecision =
  | { action: 'allow'; householdId?: string }
  | { action: 'redirect'; to: '/login' | '/signin' | '/account' }
  | { action: 'unauthorized' }
  | { action: 'not-found' }
  | { action: 'unavailable'; message: string }

/**
 * Request header carrying the signed-in owner's household id to pages and routes. Set only by the
 * proxy, which first removes any copy the browser sent.
 */
export const HOUSEHOLD_HEADER = 'x-simply-household'

/** Owner sign-in pages and Auth.js routes: household mode only. */
export function isSignInPath(pathname: string): boolean {
  return pathname === '/signin' || pathname === '/api/auth' || pathname.startsWith('/api/auth/')
}

/** Public in household mode: the legal pages and icons. Matched exactly, like `isPublicPath`. */
const HOUSEHOLD_PUBLIC_PATHS = new Set(['/privacy', '/terms', '/favicon.ico', '/manifest.webmanifest', '/icon.svg'])

const isApi = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/')

/** Today's app: one family behind the shared access token. Owner sign-in doesn't exist here. */
export function singleHouseholdGate(input: { pathname: string; authMode: AuthMode; tokenValid: boolean }): GateDecision {
  const { pathname } = input
  if (isSignInPath(pathname) || pathname === '/account' || pathname === '/settings') return { action: 'not-found' }
  if (isPublicPath(pathname)) return { action: 'allow' }
  if (input.authMode === 'open') return { action: 'allow' }
  if (input.authMode === 'misconfigured') {
    return {
      action: 'unavailable',
      message: `ACCESS_TOKEN is missing, too short (under ${MIN_TOKEN_LENGTH} characters) or the example placeholder.`,
    }
  }
  if (input.tokenValid) return { action: 'allow' }
  return isApi(pathname) ? { action: 'unauthorized' } : { action: 'redirect', to: '/login' }
}

export const MIN_AUTH_SECRET_LENGTH = 32

/** Household mode can't sign anyone in without these; it says which is missing rather than half-working. */
export function householdConfigProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const missing = [
    (env.AUTH_SECRET ?? '').length < MIN_AUTH_SECRET_LENGTH && `AUTH_SECRET (at least ${MIN_AUTH_SECRET_LENGTH} characters)`,
    !env.GOOGLE_CLIENT_ID && 'GOOGLE_CLIENT_ID',
    !env.GOOGLE_CLIENT_SECRET && 'GOOGLE_CLIENT_SECRET',
  ].filter(Boolean)
  return missing.length ? `Household mode needs ${missing.join(', ')}.` : null
}

/**
 * Household mode: people sign in with Google; requests carry their household id. (Tablets will
 * pair with a device token in #23; until then only owners get in.)
 */
export function householdGate(input: {
  pathname: string
  configProblem: string | null
  householdId: string | null
}): GateDecision {
  const { pathname, householdId } = input
  if (HOUSEHOLD_PUBLIC_PATHS.has(pathname)) return { action: 'allow' }
  if (input.configProblem) return { action: 'unavailable', message: input.configProblem }
  if (pathname === '/signin') return householdId ? { action: 'redirect', to: '/account' } : { action: 'allow' }
  if (isSignInPath(pathname)) return { action: 'allow' }
  // The shared-token login belongs to single-household mode.
  if (pathname === '/login') return { action: 'redirect', to: '/signin' }
  if (pathname === '/api/login') return { action: 'not-found' }
  if (householdId) return { action: 'allow', householdId }
  return isApi(pathname) ? { action: 'unauthorized' } : { action: 'redirect', to: '/signin' }
}
