/**
 * The ways in: the only helpers that run before a household is known. Each one starts from
 * something the request proves (an owner's Google account, a device token hash) and returns that
 * household's id. Everything else in `households.ts` takes the id these return.
 *
 * Pairing codes are the other exception (they exist before any household approves them); their
 * helpers are in `pairing.ts`.
 */
import {
  hashDeviceToken,
  LAST_SEEN_EVERY_MS,
  newDeviceToken,
  RESEND_AFTER_MS,
  ROTATE_AFTER_MS,
  ROTATION_GRACE_MS,
} from '../deviceToken'
import type { Db, HouseholdId } from './sql'

export interface OwnerEntry {
  householdId: HouseholdId
  ownerId: string
  email: string
}

export interface DeviceEntry {
  householdId: HouseholdId
  deviceId: string
  name: string
}

/** Sign-in: the household of the owner with this Google account, if they've signed up. */
export async function findOwnerByGoogleSub(db: Db, googleSub: string): Promise<OwnerEntry | null> {
  const { rows } = await db.query<{ household_id: string; id: string; email: string }>(
    'SELECT household_id, id, email FROM owners WHERE google_sub = $1',
    [googleSub],
  )
  return rows[0] ? { householdId: rows[0].household_id as HouseholdId, ownerId: rows[0].id, email: rows[0].email } : null
}

/** Sign-up: a new household with its one owner, created together. */
export async function createHouseholdWithOwner(
  db: Db,
  input: { name: string; googleSub: string; email: string },
): Promise<OwnerEntry> {
  return db.transaction(async (tx) => {
    const household = await tx.query<{ id: string }>('INSERT INTO households (name) VALUES ($1) RETURNING id', [input.name])
    const householdId = household.rows[0].id as HouseholdId
    const owner = await tx.query<{ id: string }>(
      'INSERT INTO owners (household_id, google_sub, email) VALUES ($1, $2, $3) RETURNING id',
      [householdId, input.googleSub, input.email],
    )
    return { householdId, ownerId: owner.rows[0].id, email: input.email }
  })
}

export const NEW_HOUSEHOLD_NAME = 'My household'

/**
 * Owner sign-in: the owner's household, created on their first sign-in. Keeps the stored email in
 * step with Google's. If two first sign-ins race, the loser finds the winner's household.
 */
export async function signInOwner(db: Db, input: { googleSub: string; email: string }): Promise<OwnerEntry> {
  const existing = await findOwnerByGoogleSub(db, input.googleSub)
  if (existing) {
    if (existing.email === input.email) return existing
    await db.query('UPDATE owners SET email = $2 WHERE id = $1', [existing.ownerId, input.email])
    return { ...existing, email: input.email }
  }
  try {
    return await createHouseholdWithOwner(db, { name: NEW_HOUSEHOLD_NAME, ...input })
  } catch (error) {
    const raced = await findOwnerByGoogleSub(db, input.googleSub)
    if (raced) return raced
    throw error
  }
}

/** A tablet's request: the household of the device with this token hash, unless it was revoked. */
export async function findDeviceByTokenHash(db: Db, tokenHash: Uint8Array): Promise<DeviceEntry | null> {
  const { rows } = await db.query<{ household_id: string; id: string; name: string }>(
    'SELECT household_id, id, name FROM devices WHERE token_hash = $1 AND revoked_at IS NULL',
    [tokenHash],
  )
  return rows[0] ? { householdId: rows[0].household_id as HouseholdId, deviceId: rows[0].id, name: rows[0].name } : null
}

export interface DeviceRequest extends DeviceEntry {
  /** Set when the tablet should store a new token (its cookie is replaced on this response). */
  newToken?: string
}

/**
 * A tablet's request: the household of the device holding this token, unless it was revoked.
 * Along the way it rotates a token older than 30 days (the replaced one keeps working for 24
 * hours), gives a fresh token to a tablet that evidently missed its last one, and records when the
 * device was last seen (at most once an hour).
 */
export async function authenticateDevice(db: Db, token: string, now: Date = new Date()): Promise<DeviceRequest | null> {
  const hash = hashDeviceToken(token)
  const { rows } = await db.query<{
    id: string
    household_id: string
    name: string
    current: boolean
    token_issued_at: Date
    last_seen_at: Date | null
  }>(
    `SELECT id, household_id, name, token_hash = $1 AS current, token_issued_at, last_seen_at FROM devices
      WHERE revoked_at IS NULL AND (token_hash = $1 OR (previous_token_hash = $1 AND previous_token_expires_at > $2))`,
    [hash, now],
  )
  const row = rows[0]
  if (!row) return null
  const device: DeviceRequest = { householdId: row.household_id as HouseholdId, deviceId: row.id, name: row.name }
  const age = now.getTime() - new Date(row.token_issued_at).getTime()

  if (row.current && age >= ROTATE_AFTER_MS) {
    // Only one of several requests racing with the same old token wins; the others are let through.
    const next = newDeviceToken()
    const rotated = await db.query(
      `UPDATE devices SET previous_token_hash = token_hash, previous_token_expires_at = $3,
              token_hash = $4, token_issued_at = $5
        WHERE id = $1 AND token_hash = $2 RETURNING id`,
      [row.id, hash, new Date(now.getTime() + ROTATION_GRACE_MS), hashDeviceToken(next), now],
    )
    if (rotated.rows.length) device.newToken = next
  } else if (!row.current && age >= RESEND_AFTER_MS) {
    // The replaced token, well after the rotation: the tablet never stored the new one.
    const next = newDeviceToken()
    const resent = await db.query(
      `UPDATE devices SET token_hash = $3, token_issued_at = $4
        WHERE id = $1 AND previous_token_hash = $2 AND token_issued_at = $5 RETURNING id`,
      [row.id, hash, hashDeviceToken(next), now, row.token_issued_at],
    )
    if (resent.rows.length) device.newToken = next
  }

  if (!row.last_seen_at || now.getTime() - new Date(row.last_seen_at).getTime() >= LAST_SEEN_EVERY_MS) {
    await db.query(
      `UPDATE devices SET last_seen_at = $2
        WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at <= $3)`,
      [row.id, now, new Date(now.getTime() - LAST_SEEN_EVERY_MS)],
    )
  }
  return device
}
