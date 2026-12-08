/**
 * Pairing codes: what an unpaired tablet shows so its owner can approve it from a phone.
 * These rules are shared with the tablet's screen; `pairingSecrets.ts` makes and hashes codes and
 * nonces on the server, `db/pairing.ts` stores them (as hashes) and `api/pair/*` serves them.
 */

/** No look-alikes: no 0/O, 1/I/L. Codes are case-insensitive. */
export const PAIRING_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const PAIRING_CODE_LENGTH = 6
export const PAIRING_TTL_MS = 10 * 60 * 1000
/** How often the tablet asks whether its code was approved. */
export const PAIRING_POLL_MS = 3000

/** HttpOnly cookie holding the tablet's random nonce; a code only answers to the tablet it was made for. */
export const PAIR_COOKIE = 'sd_pair'
export const PAIR_COOKIE_MAX_AGE = 30 * 24 * 60 * 60

/** The code as typed (any case, with spaces or a hyphen), or null if it can't be one. */
export function normalizePairingCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '')
  if (code.length !== PAIRING_CODE_LENGTH) return null
  return [...code].every((c) => PAIRING_ALPHABET.includes(c)) ? code : null
}

/** How the tablet shows it: `K7P-4QD`. */
export function formatPairingCode(code: string): string {
  return `${code.slice(0, 3)}-${code.slice(3)}`
}

/** Where the QR code points: the owner's approval page (#24), with the code filled in. */
export function approvalUrl(origin: string, code: string): string {
  return `${origin}/pair/approve?code=${code}`
}
