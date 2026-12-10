/** The Photos part of the settings page (household mode). */
import { encryptionKey, ENCRYPTION_KEY_PROBLEM } from './crypto'
import { listPhotos } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import { householdPhotosGoogle } from './householdPhotos'
import { PHOTO_STORE_PROBLEM, photoStoreConfigured } from './photoStore'

export type PhotoSettings =
  | { status: 'misconfigured'; problem: string }
  | { status: 'not-connected'; count: number }
  | { status: 'connected'; count: number; photos: PhotoThumb[] }

/** A photo on the settings page, shown as a thumbnail. */
export interface PhotoThumb {
  id: string
  url: string
}

export async function loadPhotoSettings(db: Db, householdId: HouseholdId, env: NodeJS.ProcessEnv = process.env): Promise<PhotoSettings> {
  if (!encryptionKey(env)) return { status: 'misconfigured', problem: ENCRYPTION_KEY_PROBLEM }
  if (!photoStoreConfigured(env)) return { status: 'misconfigured', problem: PHOTO_STORE_PROBLEM }
  const photos = await listPhotos(db, householdId)
  const count = photos.length
  if (!(await householdPhotosGoogle(db, householdId, env))) return { status: 'not-connected', count }
  return { status: 'connected', count, photos: photos.map((p) => ({ id: p.id, url: `/api/photos/${p.id}?size=thumb` })) }
}
