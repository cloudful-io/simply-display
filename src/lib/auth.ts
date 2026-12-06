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

/** Without ACCESS_TOKEN the app is open in development and refuses everything in production. */
export function authMode(env: NodeJS.ProcessEnv = process.env): AuthMode {
  if (env.ACCESS_TOKEN) return 'locked'
  return env.NODE_ENV === 'production' ? 'misconfigured' : 'open'
}

export async function isValidCookie(cookie: string | undefined, accessToken: string): Promise<boolean> {
  if (!cookie) return false
  return constantTimeEqual(cookie, await tokenDigest(accessToken))
}

export async function isValidToken(candidate: string, accessToken: string): Promise<boolean> {
  return constantTimeEqual(await tokenDigest(candidate), await tokenDigest(accessToken))
}
