/**
 * Rotating ENCRYPTION_KEY: re-encrypts everything stored encrypted with the new key.
 *
 * 1. Set the new key as ENCRYPTION_KEY and the old one as ENCRYPTION_KEY_PREVIOUS, and deploy: the
 *    app then opens values under either key and writes new ones with the new key.
 * 2. Run `npm run rotate-key` with the same variables. It re-encrypts Google refresh tokens, iCal
 *    addresses and photo copies that still use the old key. Running it again is safe: values already
 *    under the new key are left alone, so it can be re-run after an interruption.
 *
 * Photo files are never overwritten (Blob storage's CDN would keep serving the old content): each
 * photo's copy and thumbnail are re-encrypted into new files, the row is pointed at them, and the old
 * files are deleted. Files no row points at (left by an interrupted copy) are left alone; they're
 * deleted with their household.
 * 3. Once it reports nothing left to rotate and no failures, remove ENCRYPTION_KEY_PREVIOUS.
 *
 * Imports use .ts extensions so the script can load this file with Node directly.
 */
import { encryptBytes, openBytes, reencryptBytes } from './crypto.ts'
import type { Db } from './db/sql.ts'
import { newPhotoKey, photoKeys, thumbKey, type PhotoStore, type StoredFile } from './photoStore.ts'

export interface RotationCount {
  /** Re-encrypted with the new key. */
  rotated: number
  /** Already under the new key. */
  current: number
  /** Open with neither key (or couldn't be written back): what and why, without any secret. */
  failed: string[]
}

export interface RotationReport {
  googleTokens: RotationCount
  icalAddresses: RotationCount
  /** Photos (each a copy and its thumbnail); null when there's no photo store to rotate. */
  photos: RotationCount | null
}

const PARALLEL_FILES = 8

const emptyCount = (): RotationCount => ({ rotated: 0, current: 0, failed: [] })
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Re-encrypts rows of one column. Each update only applies if the row still holds the value that was
 * read, so a value written meanwhile (a new sign-in) isn't overwritten with an older one.
 */
async function rotateColumn(db: Db, table: string, idColumn: string, column: string, env: NodeJS.ProcessEnv): Promise<RotationCount> {
  const count = emptyCount()
  const { rows } = await db.query<{ id: string; value: Uint8Array }>(
    `SELECT ${idColumn} AS id, ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL`,
  )
  for (const row of rows) {
    try {
      const next = reencryptBytes(row.value, '', env)
      if (!next) {
        count.current++
        continue
      }
      await db.query(`UPDATE ${table} SET ${column} = $2 WHERE ${idColumn} = $1 AND ${column} = $3`, [row.id, next, row.value])
      count.rotated++
    } catch (error) {
      count.failed.push(`${table} ${row.id}: ${reason(error)}`)
    }
  }
  return count
}

const bytesOf = async (file: StoredFile) => new Uint8Array(await new Response(file.body).arrayBuffer())

/** Moves each photo still under the previous key to new files under the current key (`raw`: files as stored). */
async function rotatePhotos(db: Db, raw: PhotoStore, env: NodeJS.ProcessEnv): Promise<RotationCount> {
  const count = emptyCount()
  const { rows } = await db.query<{ id: string; household_id: string; storage_key: string }>(
    'SELECT id, household_id, storage_key FROM photos ORDER BY household_id, position',
  )
  for (let i = 0; i < rows.length; i += PARALLEL_FILES) {
    await Promise.all(
      rows.slice(i, i + PARALLEL_FILES).map(async (row) => {
        const oldKey = row.storage_key
        try {
          // Straight from storage: the CDN's copy of a file could be out of date.
          const copy = await raw.get(oldKey, { fresh: true })
          if (!copy) throw new Error('missing from storage')
          const opened = openBytes(await bytesOf(copy), oldKey, env)
          if (opened.current) {
            count.current++
            return
          }
          const thumb = await raw.get(thumbKey(oldKey), { fresh: true })
          const thumbPlain = thumb ? openBytes(await bytesOf(thumb), thumbKey(oldKey), env).plaintext : null

          const newKey = newPhotoKey(row.household_id)
          await raw.put(newKey, encryptBytes(opened.plaintext, newKey, env), 'application/octet-stream')
          if (thumbPlain) await raw.put(thumbKey(newKey), encryptBytes(thumbPlain, thumbKey(newKey), env), 'application/octet-stream')
          // Only if the photo is still there and unchanged (not replaced or deleted meanwhile).
          const { rows: moved } = await db.query('UPDATE photos SET storage_key = $2 WHERE id = $1 AND storage_key = $3 RETURNING id', [
            row.id,
            newKey,
            oldKey,
          ])
          await raw.delete(photoKeys([moved.length ? oldKey : newKey]))
          if (moved.length) count.rotated++
        } catch (error) {
          count.failed.push(`photo ${row.id}: ${reason(error)}`)
        }
      }),
    )
  }
  return count
}

/** Re-encrypts everything still under ENCRYPTION_KEY_PREVIOUS with ENCRYPTION_KEY. */
export async function rotateEncryption(db: Db, rawPhotoStore: PhotoStore | null, env: NodeJS.ProcessEnv = process.env): Promise<RotationReport> {
  return {
    googleTokens: await rotateColumn(db, 'google_grants', 'owner_id', 'encrypted_refresh_token', env),
    icalAddresses: await rotateColumn(db, 'calendars', 'id', 'encrypted_ical_url', env),
    photos: rawPhotoStore ? await rotatePhotos(db, rawPhotoStore, env) : null,
  }
}
