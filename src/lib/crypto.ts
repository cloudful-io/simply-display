/**
 * Encryption for secrets kept in the database (Google refresh tokens). AES-256-GCM with a key from
 * the ENCRYPTION_KEY environment variable, so a copy of the database alone can't read them.
 *
 * Stored layout: version (1 byte) | IV (12 bytes) | auth tag (16 bytes) | ciphertext. The version
 * byte leaves room for key rotation (#29).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const VERSION = 1
const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32

/** The key, or null when ENCRYPTION_KEY is missing or isn't 32 bytes in base64. */
export function encryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const raw = env.ENCRYPTION_KEY?.trim()
  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null
  const key = Buffer.from(raw, 'base64')
  return key.length === KEY_BYTES ? key : null
}

export const ENCRYPTION_KEY_PROBLEM = 'ENCRYPTION_KEY is missing or invalid (32 random bytes in base64: openssl rand -base64 32).'

function requireKey(env: NodeJS.ProcessEnv): Buffer {
  const key = encryptionKey(env)
  if (!key) throw new Error(ENCRYPTION_KEY_PROBLEM)
  return key
}

export function encryptSecret(plaintext: string, env: NodeJS.ProcessEnv = process.env): Buffer {
  const key = requireKey(env)
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ciphertext])
}

/** Throws if the data was changed, or was encrypted with another key. */
export function decryptSecret(stored: Uint8Array, env: NodeJS.ProcessEnv = process.env): string {
  const key = requireKey(env)
  const data = Buffer.from(stored)
  if (data.length < 1 + IV_BYTES + TAG_BYTES || data[0] !== VERSION) throw new Error('Unrecognised encrypted value')
  const iv = data.subarray(1, 1 + IV_BYTES)
  const tag = data.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data.subarray(1 + IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8')
}
