/**
 * What the proxy does with a request, as pure decisions so they can be unit-tested.
 * `src/proxy.ts` gathers the inputs (cookies, session, device) and turns the decision into a response.
 */

export type GateDecision =
  /** `viewer`: whether the household came from the owner's session or a tablet's device token. */
  | { action: 'allow'; householdId?: string; viewer?: Viewer }
  /** `returnHere`: after signing in, come back to this page (with its query). */
  | { action: 'redirect'; to: '/' | '/signin' | '/account' | '/pair'; returnHere?: true }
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

/** Owner sign-in pages and Auth.js routes. */
export function isSignInPath(pathname: string): boolean {
  return pathname === '/signin' || pathname === '/api/auth' || pathname.startsWith('/api/auth/')
}

/** The owner's pages. */
const OWNER_PAGES = new Set(['/account', '/settings', '/devices'])

/** Tablet pairing: the pairing screen, its API, and the approval page. */
export function isPairingPath(pathname: string): boolean {
  return ['/pair', '/api/pair'].some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** What an unpaired tablet needs before anyone has approved it. */
const PAIRING_PUBLIC_PATHS = new Set(['/pair', '/api/pair/start', '/api/pair/status'])

/** Pages and files anyone may load: matched exactly, so a new route can't become public by its name. */
const PUBLIC_PATHS = new Set([
  '/privacy',
  '/terms',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icon.svg',
  // Home-screen icons: iOS's apple-touch-icon (src/app/apple-icon.png) and the manifest's PNGs (public/icons).
  '/apple-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  // How to keep a tablet on as a display, for owners and tablets alike.
  '/tablet-setup',
  // The homepage's demo clip and its poster (public/demo).
  '/demo/simply-display.webm',
  '/demo/simply-display-poster.jpg',
])

const isApi = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/')

export const MIN_AUTH_SECRET_LENGTH = 32

/** The app can't sign anyone in without these; it says which is missing rather than half-working. */
export function householdConfigProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const missing = [
    !env.DATABASE_URL?.trim() && 'DATABASE_URL',
    (env.AUTH_SECRET ?? '').length < MIN_AUTH_SECRET_LENGTH && `AUTH_SECRET (at least ${MIN_AUTH_SECRET_LENGTH} characters)`,
    !env.GOOGLE_CLIENT_ID && 'GOOGLE_CLIENT_ID',
    !env.GOOGLE_CLIENT_SECRET && 'GOOGLE_CLIENT_SECRET',
  ].filter(Boolean)
  return missing.length ? `Simply Display needs ${missing.join(', ')}.` : null
}

/**
 * Owners sign in with Google, and paired tablets send a device token; either way
 * requests carry their household id. A tablet's token opens the display and its APIs, never the
 * owner's pages. Visitors with neither see the public homepage at `/`; a removed tablet is sent to the pairing screen.
 */
export function householdGate(input: {
  pathname: string
  configProblem: string | null
  /** From an owner's session. */
  householdId: string | null
  /** From a paired tablet's device token (not revoked). */
  deviceHouseholdId?: string | null
  /** The request carried a device token that no longer works (removed tablet, or a malformed token). */
  staleDevice?: boolean
}): GateDecision {
  const { pathname, householdId } = input
  const deviceHouseholdId = input.deviceHouseholdId ?? null
  if (PUBLIC_PATHS.has(pathname)) return { action: 'allow' }
  // Without a household, `/` is the public homepage, which needs no database or sign-in.
  if (input.configProblem) return pathname === '/' ? { action: 'allow' } : { action: 'unavailable', message: input.configProblem }
  if (pathname === '/signin') return householdId ? { action: 'redirect', to: '/account' } : { action: 'allow' }
  if (isSignInPath(pathname)) return { action: 'allow' }
  // A paired tablet has nothing to pair; it goes back to the display.
  if (pathname === '/pair' && deviceHouseholdId && !householdId) return { action: 'redirect', to: '/' }
  if (PAIRING_PUBLIC_PATHS.has(pathname)) return { action: 'allow' }
  // The retired shared-token login: a tablet that still opens it goes to the display, and so to pairing.
  if (pathname === '/login') return { action: 'redirect', to: '/' }
  if (householdId) return { action: 'allow', householdId, viewer: 'owner' }
  if (deviceHouseholdId && !isOwnerOnly(pathname)) return { action: 'allow', householdId: deviceHouseholdId, viewer: 'device' }
  if (isApi(pathname)) return { action: 'unauthorized' }
  // `/` is the display for a household, and the public homepage for anyone else. A tablet whose
  // token just stopped working goes back to pairing rather than to the homepage.
  if (pathname === '/') return input.staleDevice ? { action: 'redirect', to: '/pair' } : { action: 'allow' }
  // The approval page is often reached by scanning a tablet's QR code, so sign-in comes back to it
  // with the code.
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
