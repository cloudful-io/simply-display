export const AUTH_COOKIE = 'sd_auth'

/** Cookie value stored on the tablet: a SHA-256 of the access token, never the token itself. */
export async function tokenDigest(token: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`simply-display:${token}`))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export type AuthMode = 'open' | 'locked' | 'misconfigured'

/** Short enough to guess with no attempt limit; `openssl rand -hex 24` gives 48. */
export const MIN_TOKEN_LENGTH = 24
/** The placeholder once shipped in .env.example; it's public, so it never counts as a token. */
const KNOWN_PLACEHOLDERS = new Set(['change-me-to-a-long-random-string'])

/**
 * Without ACCESS_TOKEN the app is open in development and refuses everything in production.
 * A token that is too short or a known placeholder is refused in every environment.
 */
export function authMode(env: NodeJS.ProcessEnv = process.env): AuthMode {
  const token = env.ACCESS_TOKEN
  if (token) return token.length < MIN_TOKEN_LENGTH || KNOWN_PLACEHOLDERS.has(token) ? 'misconfigured' : 'locked'
  return env.NODE_ENV === 'production' ? 'misconfigured' : 'open'
}

/** Pages and files anyone may load: matched exactly, so a new route can't become public by its name. */
const PUBLIC_PATHS = new Set([
  '/login',
  '/api/login',
  '/privacy',
  '/terms',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icon.svg',
])

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname)
}

export async function isValidCookie(cookie: string | undefined, accessToken: string): Promise<boolean> {
  if (!cookie) return false
  return constantTimeEqual(cookie, await tokenDigest(accessToken))
}

export async function isValidToken(candidate: string, accessToken: string): Promise<boolean> {
  return constantTimeEqual(await tokenDigest(candidate), await tokenDigest(accessToken))
}
