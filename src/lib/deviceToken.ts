/**
 * Device tokens: what a paired tablet sends instead of an owner session. A token is 32 random
 * bytes; the server stores only its SHA-256 hash (see `db/entry.ts` and `db/pairing.ts`).
 */
import { createHash, randomBytes } from 'node:crypto'

export const DEVICE_COOKIE = 'sd_device'
/** Browsers keep a cookie at most about 400 days; rotation refreshes it long before then. */
export const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60

const DAY_MS = 24 * 60 * 60 * 1000
/** A token older than this is replaced on the tablet's next request. */
export const ROTATE_AFTER_MS = 30 * DAY_MS
/** How long the replaced token keeps working. */
export const ROTATION_GRACE_MS = DAY_MS
/**
 * A request with the replaced token shortly after a rotation is one the tablet sent alongside the
 * rotating request (the display loads several things at once): it's let through without another
 * rotation. Later than this, the tablet evidently missed the new cookie, so it gets a fresh one.
 */
export const RESEND_AFTER_MS = 10 * 60 * 1000
/** `last_seen_at` is written at most this often per device. */
export const LAST_SEEN_EVERY_MS = 60 * 60 * 1000

export function newDeviceToken(): string {
  return randomBytes(32).toString('base64url')
}

export function isDeviceToken(value: string | undefined): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

export function hashDeviceToken(token: string): Buffer {
  return createHash('sha256').update(token).digest()
}

export function deviceCookie(token: string, secure: boolean) {
  return { name: DEVICE_COOKIE, value: token, httpOnly: true, secure, sameSite: 'lax' as const, path: '/', maxAge: DEVICE_COOKIE_MAX_AGE }
}
