/**
 * The server side of pairing codes: making codes and nonces, and hashing them for storage.
 * Kept apart from `pairing.ts`, which the tablet's screen also loads.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { PAIRING_ALPHABET, PAIRING_CODE_LENGTH } from './pairing'

/** A new code, as stored and compared: six characters from the alphabet, upper case, no separator. */
export function generatePairingCode(pick: (max: number) => number = randomInt): string {
  let code = ''
  for (let i = 0; i < PAIRING_CODE_LENGTH; i++) code += PAIRING_ALPHABET[pick(PAIRING_ALPHABET.length)]
  return code
}

/** Codes are stored only as hashes. */
export function hashPairingCode(code: string): Buffer {
  return createHash('sha256').update(code).digest()
}

export function newPairingNonce(): string {
  return randomBytes(32).toString('base64url')
}

export function isPairingNonce(value: string | undefined): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

/** The nonce is stored hashed too, so the table alone can't answer a status check. */
export function hashPairingNonce(nonce: string): string {
  return createHash('sha256').update(nonce).digest('base64url')
}
