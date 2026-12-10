/**
 * Deleting a household: what Google, Blob storage and the database keep about it.
 *
 * 1. Every file in the household's Blob folder is deleted: photo copies, thumbnails, and anything left
 *    behind by an interrupted copy. If that fails, nothing else is touched, so it can be retried.
 * 2. The owner's Google grant is revoked with Google (best effort: the household is deleted even if
 *    Google can't be reached, and the owner is told to remove access themselves).
 * 3. The household row is deleted; the schema's cascades remove its owner, Google grant, devices
 *    (and their pairing codes), calendars and photos. Its tablets' tokens stop working, so they
 *    return to /pair on their next request.
 */
import { decryptSecret } from './crypto'
import { deleteHousehold, getGoogleGrant, listPhotos } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import { revokeGoogleToken } from './googleCalendar'
import { householdFolder, type PhotoStore } from './photoStore'

/** Blob storage deletes up to this many files per request. */
const DELETE_BATCH = 500

export type GoogleRevocation = 'revoked' | 'no-grant' | 'failed'

export interface DeletionResult {
  /** False when the household was already gone. */
  deleted: boolean
  google: GoogleRevocation
  /** Files deleted from the household's Blob folder. */
  files: number
}

export interface DeletionOptions {
  /** The photo store, as stored (no decryption needed to delete); null when none is configured. */
  store: PhotoStore | null
  env?: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
}

export async function deleteHouseholdEverywhere(db: Db, householdId: HouseholdId, options: DeletionOptions): Promise<DeletionResult> {
  const { store, env = process.env, fetchImpl = fetch } = options

  // Without a store the copies can't be deleted: stop before anything else is lost.
  if (!store && (await listPhotos(db, householdId)).length > 0) {
    throw new Error('Photo storage is not configured, so the photo copies cannot be deleted')
  }

  let files = 0
  if (store) {
    const keys = await store.list(householdFolder(householdId))
    for (let i = 0; i < keys.length; i += DELETE_BATCH) {
      const batch = keys.slice(i, i + DELETE_BATCH)
      await store.delete(batch)
      files += batch.length
    }
  }

  let google: GoogleRevocation = 'no-grant'
  const grant = await getGoogleGrant(db, householdId)
  if (grant) {
    try {
      await revokeGoogleToken(decryptSecret(grant.encryptedRefreshToken, env), fetchImpl)
      google = 'revoked'
    } catch (error) {
      console.error('household deletion: could not revoke the Google grant:', error)
      google = 'failed'
    }
  }

  const deleted = await deleteHousehold(db, householdId)
  return { deleted, google, files }
}
