/**
 * A household's photos (household mode): importing what the owner picked in the Google Photos
 * Picker as private copies, and listing them for the slideshow.
 *
 * Importing runs in small steps, each a separate request from the settings page, so no request
 * runs long. Each step downloads a few photos not yet copied; the last step removes the photos
 * that weren't picked again (when replacing) and closes the Picker session.
 */
import { addPhoto, listPhotos, removePhotosExcept } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import { ApiUnauthorized, GoogleAccessError, withAccessToken } from './googleCalendar'
import {
  deletePickerSession,
  downloadPhoto,
  getPickerSession,
  listPickedItems,
  MAX_PHOTOS,
  pickedPhotos,
  type PickedPhoto,
} from './googlePhotos'
import { hasPhotosScopes } from './googleScopes'
import { householdGoogle } from './householdCalendar'
import type { Photo } from './photos'
import { newPhotoKey, photoKeys, thumbKey, type PhotoStore } from './photoStore'

/** Photos copied per step: a step stays well within a request's time limit. */
export const IMPORT_BATCH = 6

type Fetch = typeof fetch

export interface ImportOptions {
  /** Replace the household's photos with this pick, instead of adding to them. */
  replace: boolean
  /** Picked items that failed to copy in an earlier step; they're skipped rather than tried forever. */
  failed: string[]
  store: PhotoStore
  env?: NodeJS.ProcessEnv
  fetchImpl?: Fetch
  batch?: number
  /**
   * Copy photos in this step. When false, a finished pick with photos to copy answers with the totals
   * at once, so the page can say how many photos it's copying before the first (slower) step.
   */
  copy?: boolean
}

export type ImportStep =
  /** The owner hasn't finished picking yet. */
  | { status: 'picking' }
  /** `ready` of the `total` picked photos are copied (including ones the household already had). */
  | { status: 'copying'; ready: number; total: number; failed: string[] }
  | {
      status: 'done'
      /** Picked photos the household has now. */
      ready: number
      /** Photos the household now has. */
      count: number
      failed: string[]
      /** Picked photos left out because the household reached MAX_PHOTOS. */
      overLimit: number
      /** Picked items that weren't photos the display can show, such as videos. */
      skipped: number
      /** Replacing found nothing to replace with, so the household's photos were kept. */
      kept: boolean
    }

/** Whether the owner has granted photo access; null if not. */
export function householdPhotosGoogle(db: Db, householdId: HouseholdId, env: NodeJS.ProcessEnv = process.env) {
  return householdGoogle(db, householdId, env, hasPhotosScopes)
}

export async function importStep(db: Db, householdId: HouseholdId, sessionId: string, options: ImportOptions): Promise<ImportStep> {
  const { replace, store, env = process.env, fetchImpl = fetch, batch = IMPORT_BATCH, copy = true } = options
  const google = await householdPhotosGoogle(db, householdId, env)
  if (!google) throw new GoogleAccessError('Photos access has not been granted')
  const failed = new Set(options.failed)

  return withAccessToken(
    google,
    async (token) => {
      const session = await getPickerSession(token, sessionId, fetchImpl)
      if (!session.done) return { status: 'picking' }

      const items = await listPickedItems(token, sessionId, fetchImpl)
      const picked = pickedPhotos(items)
      // Picked items that aren't photos the display can show (videos, for example).
      const skipped = items.length - picked.length
      // Replacing keeps at most MAX_PHOTOS of this pick; adding fills up to MAX_PHOTOS in all.
      const scope = replace ? picked.slice(0, MAX_PHOTOS) : picked
      const existing = await listPhotos(db, householdId)
      const have = new Set(existing.map((p) => p.pickerMediaId))
      const missing = scope.filter((p) => !have.has(p.mediaId))
      const room = replace ? missing.length : Math.max(0, MAX_PHOTOS - existing.length)
      const allowed = missing.slice(0, room)
      const overLimit = picked.length - scope.length + missing.length - allowed.length
      const todo = allowed.filter((p) => !failed.has(p.mediaId))

      if (!copy && todo.length) {
        const ready = scope.length - missing.length
        return { status: 'copying', ready, total: ready + todo.length, failed: [...failed] }
      }

      const step = todo.slice(0, batch)
      const results = await Promise.allSettled(
        step.map((photo, i) => copyPhoto(db, householdId, store, token, photo, existing.length + i, fetchImpl)),
      )
      for (const [i, result] of results.entries()) {
        if (result.status === 'fulfilled') continue
        // A refused token fails every photo; withAccessToken gets a new one, or it's a grant problem.
        if (result.reason instanceof ApiUnauthorized || result.reason instanceof GoogleAccessError) throw result.reason
        console.error('photos: could not copy a picked photo:', result.reason)
        failed.add(step[i].mediaId)
      }
      const failedList = [...failed]
      // Picked photos the household has now, out of those it will have when this import ends.
      const ready = scope.length - missing.length + results.filter((r) => r.status === 'fulfilled').length
      const total = scope.length - missing.length + allowed.filter((p) => !failed.has(p.mediaId)).length

      if (todo.length > step.length) return { status: 'copying', ready, total, failed: failedList }

      // Replacing removes the old photos only once some of the new pick is in: a pick with
      // nothing usable, or whose every copy failed, leaves the household's photos as they were.
      const kept = replace && ready === 0
      if (replace && !kept) {
        await store.delete(photoKeys(await removePhotosExcept(db, householdId, scope.map((p) => p.mediaId))))
      }
      await deletePickerSession(token, sessionId, fetchImpl)
      const count = (await listPhotos(db, householdId)).length
      return { status: 'done', ready, count, failed: failedList, overLimit, skipped, kept }
    },
    fetchImpl,
  )
}

async function copyPhoto(db: Db, householdId: HouseholdId, store: PhotoStore, token: string, photo: PickedPhoto, position: number, fetchImpl: Fetch) {
  const [full, thumb] = await Promise.all([downloadPhoto(token, photo, fetchImpl), downloadPhoto(token, photo, fetchImpl, 'thumb')])
  const key = newPhotoKey(householdId)
  try {
    await Promise.all([store.put(key, full.bytes, full.contentType), store.put(thumbKey(key), thumb.bytes, thumb.contentType)])
    await addPhoto(db, householdId, { pickerMediaId: photo.mediaId, storageKey: key, width: photo.width, height: photo.height, position })
  } catch (error) {
    // A failed upload, or most likely the same photo copied by a step that overlapped this one: keep theirs.
    await store.delete(photoKeys([key])).catch(() => {})
    if (!/duplicate|unique/i.test(String((error as Error).message))) throw error
  }
}

/** The household's photos for the slideshow, served from `/api/photos/<id>`. */
export async function slideshowPhotos(db: Db, householdId: HouseholdId): Promise<Photo[]> {
  return (await listPhotos(db, householdId)).map((p) => ({ url: `/api/photos/${p.id}`, width: p.width, height: p.height, sized: true }))
}
