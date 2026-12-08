/**
 * Pairing codes, the other way in besides `entry.ts`: they exist before any household approves
 * them, so these helpers take a code and the tablet's nonce rather than a household id.
 * Only hashes of codes and nonces are stored.
 */
import { randomBytes } from 'node:crypto'
import { PAIRING_TTL_MS } from '../pairing'
import { generatePairingCode, hashPairingCode } from '../pairingSecrets'
import { addDevice, type Device } from './households'
import type { Db, HouseholdId } from './sql'

export type PairingStatus = 'waiting' | 'approved' | 'expired'

const ATTEMPTS = 5

/**
 * A fresh code for the tablet holding this nonce, replacing any unapproved code it had. A code can be
 * reused once its earlier holder's has expired unapproved; codes expired a day ago are cleared out.
 */
export async function createPairingCode(
  db: Db,
  nonceHash: string,
  now: Date = new Date(),
  generate: () => string = generatePairingCode,
): Promise<{ code: string; expiresAt: Date }> {
  const expiresAt = new Date(now.getTime() + PAIRING_TTL_MS)
  await db.query(
    `DELETE FROM pairing_codes
      WHERE (device_nonce = $1 AND approved_device_id IS NULL) OR expires_at < $2::timestamptz - interval '1 day'`,
    [nonceHash, now],
  )
  for (let i = 0; i < ATTEMPTS; i++) {
    const code = generate()
    const { rows } = await db.query(
      `INSERT INTO pairing_codes (code_hash, device_nonce, expires_at, created_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (code_hash) DO UPDATE
         SET device_nonce = EXCLUDED.device_nonce, expires_at = EXCLUDED.expires_at, attempts = 0, created_at = EXCLUDED.created_at
         WHERE pairing_codes.expires_at <= $4 AND pairing_codes.approved_device_id IS NULL
       RETURNING code_hash`,
      [hashPairingCode(code), nonceHash, expiresAt, now],
    )
    if (rows.length) return { code, expiresAt }
  }
  throw new Error('Could not find a free pairing code')
}

/**
 * Whether the tablet's code was approved. A code that doesn't exist, has expired or belongs to
 * another tablet all answer "expired", so a status check reveals nothing about other codes.
 */
export async function pairingStatus(db: Db, code: string, nonceHash: string, now: Date = new Date()): Promise<PairingStatus> {
  const { rows } = await db.query<{ expires_at: Date; approved_device_id: string | null }>(
    'SELECT expires_at, approved_device_id FROM pairing_codes WHERE code_hash = $1 AND device_nonce = $2',
    [hashPairingCode(code), nonceHash],
  )
  const row = rows[0]
  if (!row) return 'expired'
  if (row.approved_device_id) return 'approved'
  return new Date(row.expires_at) > now ? 'waiting' : 'expired'
}

/**
 * Marks a code approved for a device (used by the approval page, #24). Codes work once: false if the
 * code is unknown, expired or already approved.
 */
export async function approvePairingCode(db: Db, code: string, deviceId: string, now: Date = new Date()): Promise<boolean> {
  const { rows } = await db.query(
    `UPDATE pairing_codes SET approved_device_id = $2
      WHERE code_hash = $1 AND approved_device_id IS NULL AND expires_at > $3
      RETURNING code_hash`,
    [hashPairingCode(code), deviceId, now],
  )
  return rows.length > 0
}

const NO_MATCH = Symbol('no match')

/**
 * The owner approves a tablet's code: the device is created in their household and the code marked
 * approved, together. Null (and no device) when the code is unknown, expired or already used.
 *
 * The device starts with a random token hash that no token matches; the tablet's own token is
 * issued when it picks up the approval (#25).
 */
export async function approvePairing(
  db: Db,
  householdId: HouseholdId,
  input: { code: string; name: string },
  now: Date = new Date(),
): Promise<Device | null> {
  try {
    return await db.transaction(async (tx) => {
      const device = await addDevice(tx, householdId, { name: input.name, tokenHash: randomBytes(32) })
      if (!(await approvePairingCode(tx, input.code, device.id, now))) throw NO_MATCH
      return device
    })
  } catch (error) {
    if (error === NO_MATCH) return null
    throw error
  }
}
