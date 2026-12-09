/**
 * What the proxy does with a request, as pure decisions so both modes can be unit-tested.
 * `src/proxy.ts` gathers the inputs (mode, cookies, session) and turns the decision into a response.
 */
import { isPublicPath, MIN_TOKEN_LENGTH, type AuthMode } from './auth'

export type GateDecision =
  /** `viewer`: whether the household came from the owner's session or a tablet's device token. */
  | { action: 'allow'; householdId?: string; viewer?: Viewer }
  /** `returnHere`: after signing in, come back to this page (with its query). */
  | { action: 'redirect'; to: '/' | '/login' | '/signin' | '/account' | '/pair'; returnHere?: true }
  | { action: 'unauthorized' }
  | { action: 'not-found' }
  | { action: 'unavailable'; message: string }

/**
 * Request header carrying the signed-in owner's household id to pages and routes. Set only by the
 * proxy, which first removes any copy the browser sent.
 */
export const HOUSEHOLD_HEADER = 'x-simply-household'

/** Who is asking for the household's data: its owner, or one of its paired tablets. */
export type Viewer = 'owner' | 'device'

/** Request header carrying the `Viewer`, set and cleared by the proxy alongside HOUSEHOLD_HEADER. */
export const VIEWER_HEADER = 'x-simply-viewer'

/** Owner sign-in pages and Auth.js routes: household mode only. */
export function isSignInPath(pathname: string): boolean {
  return pathname === '/signin' || pathname === '/api/auth' || pathname.startsWith('/api/auth/')
}

/** Owner pages, which exist only in household mode. */
const OWNER_PAGES = new Set(['/account', '/settings', '/devices'])

/** Tablet pairing (household mode only): the pairing screen, its API, and later the approval page. */
export function isPairingPath(pathname: string): boolean {
  return ['/pair', '/api/pair'].some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** What an unpaired tablet needs before anyone has approved it. */
const PAIRING_PUBLIC_PATHS = new Set(['/pair', '/api/pair/start', '/api/pair/status'])

/** Public in household mode: the legal pages and icons. Matched exactly, like `isPublicPath`. */
const HOUSEHOLD_PUBLIC_PATHS = new Set(['/privacy', '/terms', '/favicon.ico', '/manifest.webmanifest', '/icon.svg'])

const isApi = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/')

/** Today's app: one family behind the shared access token. Owner sign-in doesn't exist here. */
export function singleHouseholdGate(input: { pathname: string; authMode: AuthMode; tokenValid: boolean }): GateDecision {
  const { pathname } = input
  if (isSignInPath(pathname) || isPairingPath(pathname) || OWNER_PAGES.has(pathname)) {
    return { action: 'not-found' }
  }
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
 * Household mode: owners sign in with Google, and paired tablets send a device token; either way
 * requests carry their household id. A tablet's token opens the display and its APIs, never the
 * owner's pages. An unpaired (or removed) tablet opening the display is sent to the pairing screen.
 */
export function householdGate(input: {
  pathname: string
  configProblem: string | null
  /** From an owner's session. */
  householdId: string | null
  /** From a paired tablet's device token (not revoked). */
  deviceHouseholdId?: string | null
}): GateDecision {
  const { pathname, householdId } = input
  const deviceHouseholdId = input.deviceHouseholdId ?? null
  if (HOUSEHOLD_PUBLIC_PATHS.has(pathname)) return { action: 'allow' }
  if (input.configProblem) return { action: 'unavailable', message: input.configProblem }
  if (pathname === '/signin') return householdId ? { action: 'redirect', to: '/account' } : { action: 'allow' }
  if (isSignInPath(pathname)) return { action: 'allow' }
  // A paired tablet has nothing to pair; it goes back to the display.
  if (pathname === '/pair' && deviceHouseholdId && !householdId) return { action: 'redirect', to: '/' }
  if (PAIRING_PUBLIC_PATHS.has(pathname)) return { action: 'allow' }
  // The shared-token login belongs to single-household mode.
  if (pathname === '/login') return { action: 'redirect', to: '/signin' }
  if (pathname === '/api/login') return { action: 'not-found' }
  if (householdId) return { action: 'allow', householdId, viewer: 'owner' }
  if (deviceHouseholdId && !isOwnerOnly(pathname)) return { action: 'allow', householdId: deviceHouseholdId, viewer: 'device' }
  if (isApi(pathname)) return { action: 'unauthorized' }
  // The display is what a tablet opens; the other pages are for people. The approval page is often
  // reached by scanning a tablet's QR code, so sign-in comes back to it with the code.
  if (pathname === '/') return { action: 'redirect', to: '/pair' }
  return pathname === APPROVAL_PATH ? { action: 'redirect', to: '/signin', returnHere: true } : { action: 'redirect', to: '/signin' }
}

const APPROVAL_PATH = '/pair/approve'

/** Pages a tablet's device token never opens: they're for the owner. */
function isOwnerOnly(pathname: string): boolean {
  return OWNER_PAGES.has(pathname) || pathname === APPROVAL_PATH || isPairingPath(pathname)
}

/** Where sign-in goes afterwards: back to the approval page (with at most a code), otherwise the account page. */
export function signInReturnPath(next: string | undefined): string {
  return next && /^\/pair\/approve(\?code=[A-Za-z0-9-]{1,12})?$/.test(next) ? next : '/account'
}
