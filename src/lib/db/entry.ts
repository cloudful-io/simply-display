/**
 * The ways in: the only helpers that run before a household is known. Each one starts from
 * something the request proves (an owner's Google account, a device token hash) and returns that
 * household's id. Everything else in `households.ts` takes the id these return.
 *
 * Pairing codes are the other exception (they exist before any household approves them); their
 * helpers arrive with device pairing (#23).
 */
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
