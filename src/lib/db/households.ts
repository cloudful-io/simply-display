/**
 * Household data. Every helper takes the household's id (as found by `entry.ts`) and every query
 * filters by it, so one household's request can't read or change another's rows. Keep it that way:
 * add new queries here with the same `household_id` condition, never as an unscoped helper.
 */
import { isUuid, type Db, type HouseholdId } from './sql'

export interface Household {
  id: HouseholdId
  name: string
  settings: Record<string, unknown>
  createdAt: Date
}

export interface Owner {
  id: string
  googleSub: string
  email: string
  createdAt: Date
}

export interface GoogleGrant {
  encryptedRefreshToken: Buffer
  scopes: string[]
  updatedAt: Date
}

export interface Device {
  id: string
  name: string
  createdAt: Date
  lastSeenAt: Date | null
  revokedAt: Date | null
}

export interface CalendarInput {
  googleCalendarId: string
  displayName: string
  position: number
}

/** One of the household's chosen Google calendars. */
export interface Calendar {
  id: string
  googleCalendarId: string
  displayName: string
  position: number
}

export interface PhotoInput {
  pickerMediaId: string
  storageKey: string
  width: number
  height: number
  position: number
}

export interface Photo extends PhotoInput {
  id: string
  pickedAt: Date
}

// ---------- Household ----------

export async function getHousehold(db: Db, householdId: HouseholdId): Promise<Household | null> {
  const { rows } = await db.query<{ id: string; name: string; settings: Record<string, unknown>; created_at: Date }>(
    'SELECT id, name, settings, created_at FROM households WHERE id = $1',
    [householdId],
  )
  const row = rows[0]
  return row ? { id: row.id as HouseholdId, name: row.name, settings: row.settings, createdAt: row.created_at } : null
}

export async function updateHouseholdSettings(
  db: Db,
  householdId: HouseholdId,
  settings: Record<string, unknown>,
): Promise<boolean> {
  const { rows } = await db.query('UPDATE households SET settings = $2::text::jsonb WHERE id = $1 RETURNING id', [
    householdId,
    JSON.stringify(settings),
  ])
  return rows.length > 0
}

/** Deletes the household and, through the schema's cascades, everything it owns. */
export async function deleteHousehold(db: Db, householdId: HouseholdId): Promise<boolean> {
  const { rows } = await db.query('DELETE FROM households WHERE id = $1 RETURNING id', [householdId])
  return rows.length > 0
}

// ---------- Owner and Google access ----------

export async function getOwner(db: Db, householdId: HouseholdId): Promise<Owner | null> {
  const { rows } = await db.query<{ id: string; google_sub: string; email: string; created_at: Date }>(
    'SELECT id, google_sub, email, created_at FROM owners WHERE household_id = $1',
    [householdId],
  )
  const row = rows[0]
  return row ? { id: row.id, googleSub: row.google_sub, email: row.email, createdAt: row.created_at } : null
}

/** Stores the owner's (already encrypted) refresh token, replacing any earlier one. */
export async function saveGoogleGrant(
  db: Db,
  householdId: HouseholdId,
  grant: { encryptedRefreshToken: Uint8Array; scopes: string[] },
): Promise<boolean> {
  const { rows } = await db.query(
    `INSERT INTO google_grants (owner_id, encrypted_refresh_token, scopes)
     SELECT id, $2, $3 FROM owners WHERE household_id = $1
     ON CONFLICT (owner_id) DO UPDATE
       SET encrypted_refresh_token = EXCLUDED.encrypted_refresh_token, scopes = EXCLUDED.scopes, updated_at = now()
     RETURNING owner_id`,
    [householdId, grant.encryptedRefreshToken, grant.scopes],
  )
  return rows.length > 0
}

export async function getGoogleGrant(db: Db, householdId: HouseholdId): Promise<GoogleGrant | null> {
  const { rows } = await db.query<{ encrypted_refresh_token: Uint8Array; scopes: string[]; updated_at: Date }>(
    `SELECT g.encrypted_refresh_token, g.scopes, g.updated_at
     FROM google_grants g JOIN owners o ON o.id = g.owner_id
     WHERE o.household_id = $1`,
    [householdId],
  )
  const row = rows[0]
  return row
    ? { encryptedRefreshToken: Buffer.from(row.encrypted_refresh_token), scopes: row.scopes, updatedAt: row.updated_at }
    : null
}

// ---------- Devices ----------

interface DeviceRow {
  id: string
  name: string
  created_at: Date
  last_seen_at: Date | null
  revoked_at: Date | null
}

const DEVICE_COLUMNS = 'id, name, created_at, last_seen_at, revoked_at'

function toDevice(row: DeviceRow): Device {
  return { id: row.id, name: row.name, createdAt: row.created_at, lastSeenAt: row.last_seen_at, revokedAt: row.revoked_at }
}

export async function listDevices(db: Db, householdId: HouseholdId): Promise<Device[]> {
  const { rows } = await db.query<DeviceRow>(
    `SELECT ${DEVICE_COLUMNS} FROM devices WHERE household_id = $1 ORDER BY created_at, id`,
    [householdId],
  )
  return rows.map(toDevice)
}

export async function addDevice(
  db: Db,
  householdId: HouseholdId,
  device: { name: string; tokenHash: Uint8Array },
): Promise<Device> {
  const { rows } = await db.query<DeviceRow>(
    `INSERT INTO devices (household_id, name, token_hash) VALUES ($1, $2, $3) RETURNING ${DEVICE_COLUMNS}`,
    [householdId, device.name, device.tokenHash],
  )
  return toDevice(rows[0])
}

/** False when the device isn't this household's (or doesn't exist). */
export async function renameDevice(db: Db, householdId: HouseholdId, deviceId: string, name: string): Promise<boolean> {
  if (!isUuid(deviceId)) return false
  const { rows } = await db.query('UPDATE devices SET name = $3 WHERE household_id = $1 AND id = $2 RETURNING id', [
    householdId,
    deviceId,
    name,
  ])
  return rows.length > 0
}

/** False when the device isn't this household's (or doesn't exist). Revoking twice keeps the first time. */
export async function revokeDevice(db: Db, householdId: HouseholdId, deviceId: string): Promise<boolean> {
  if (!isUuid(deviceId)) return false
  const { rows } = await db.query(
    'UPDATE devices SET revoked_at = COALESCE(revoked_at, now()) WHERE household_id = $1 AND id = $2 RETURNING id',
    [householdId, deviceId],
  )
  return rows.length > 0
}

// ---------- Calendars ----------

interface CalendarRow {
  id: string
  google_calendar_id: string
  display_name: string
  position: number
}

const CALENDAR_COLUMNS = 'id, google_calendar_id, display_name, position'

function toCalendar(row: CalendarRow): Calendar {
  return {
    id: row.id,
    googleCalendarId: row.google_calendar_id,
    displayName: row.display_name,
    position: row.position,
  }
}

export async function listCalendars(db: Db, householdId: HouseholdId): Promise<Calendar[]> {
  const { rows } = await db.query<CalendarRow>(
    `SELECT ${CALENDAR_COLUMNS} FROM calendars WHERE household_id = $1 ORDER BY position, id`,
    [householdId],
  )
  return rows.map(toCalendar)
}

export async function addCalendar(db: Db, householdId: HouseholdId, calendar: CalendarInput): Promise<Calendar> {
  const { rows } = await db.query<CalendarRow>(
    `INSERT INTO calendars (household_id, google_calendar_id, display_name, position)
     VALUES ($1, $2, $3, $4) RETURNING ${CALENDAR_COLUMNS}`,
    [householdId, calendar.googleCalendarId, calendar.displayName, calendar.position],
  )
  return toCalendar(rows[0])
}

/** The household's calendars become exactly these, in this order (position 0 first). */
export async function replaceGoogleCalendars(
  db: Db,
  householdId: HouseholdId,
  calendars: { googleCalendarId: string; displayName: string }[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(`DELETE FROM calendars WHERE household_id = $1`, [householdId])
    for (const [position, c] of calendars.entries()) {
      await tx.query(
        `INSERT INTO calendars (household_id, google_calendar_id, display_name, position) VALUES ($1, $2, $3, $4)`,
        [householdId, c.googleCalendarId, c.displayName, position],
      )
    }
  })
}

// ---------- Task lists ----------

export interface TaskList {
  id: string
  googleTaskListId: string
  displayName: string
  position: number
}

interface TaskListRow {
  id: string
  google_tasklist_id: string
  display_name: string
  position: number
}

export async function listTaskLists(db: Db, householdId: HouseholdId): Promise<TaskList[]> {
  const { rows } = await db.query<TaskListRow>(
    `SELECT id, google_tasklist_id, display_name, position FROM task_lists WHERE household_id = $1 ORDER BY position, id`,
    [householdId],
  )
  return rows.map((row) => ({ id: row.id, googleTaskListId: row.google_tasklist_id, displayName: row.display_name, position: row.position }))
}

/** The household's task lists become exactly these, in this order (position 0 first). */
export async function replaceTaskLists(
  db: Db,
  householdId: HouseholdId,
  lists: { googleTaskListId: string; displayName: string }[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(`DELETE FROM task_lists WHERE household_id = $1`, [householdId])
    for (const [position, list] of lists.entries()) {
      await tx.query(
        `INSERT INTO task_lists (household_id, google_tasklist_id, display_name, position) VALUES ($1, $2, $3, $4)`,
        [householdId, list.googleTaskListId, list.displayName, position],
      )
    }
  })
}

// ---------- Photos ----------

interface PhotoRow {
  id: string
  picker_media_id: string
  storage_key: string
  width: number
  height: number
  position: number
  picked_at: Date
}

const PHOTO_COLUMNS = 'id, picker_media_id, storage_key, width, height, position, picked_at'

function toPhoto(row: PhotoRow): Photo {
  return {
    id: row.id,
    pickerMediaId: row.picker_media_id,
    storageKey: row.storage_key,
    width: row.width,
    height: row.height,
    position: row.position,
    pickedAt: row.picked_at,
  }
}

export async function listPhotos(db: Db, householdId: HouseholdId): Promise<Photo[]> {
  const { rows } = await db.query<PhotoRow>(
    `SELECT ${PHOTO_COLUMNS} FROM photos WHERE household_id = $1 ORDER BY position, id`,
    [householdId],
  )
  return rows.map(toPhoto)
}

export async function addPhoto(db: Db, householdId: HouseholdId, photo: PhotoInput): Promise<Photo> {
  const { rows } = await db.query<PhotoRow>(
    `INSERT INTO photos (household_id, picker_media_id, storage_key, width, height, position)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${PHOTO_COLUMNS}`,
    [householdId, photo.pickerMediaId, photo.storageKey, photo.width, photo.height, photo.position],
  )
  return toPhoto(rows[0])
}

/** One of the household's photos; null when the id isn't this household's (or doesn't exist). */
export async function getPhoto(db: Db, householdId: HouseholdId, photoId: string): Promise<Photo | null> {
  if (!isUuid(photoId)) return null
  const { rows } = await db.query<PhotoRow>(`SELECT ${PHOTO_COLUMNS} FROM photos WHERE household_id = $1 AND id = $2`, [
    householdId,
    photoId,
  ])
  return rows[0] ? toPhoto(rows[0]) : null
}

/**
 * Removes the household's photos other than those picked as `keepMediaIds` (all of them when it's
 * empty). Returns the removed photos' storage keys, so their copies can be deleted.
 */
export async function removePhotosExcept(db: Db, householdId: HouseholdId, keepMediaIds: string[]): Promise<string[]> {
  const { rows } = await db.query<{ storage_key: string }>(
    'DELETE FROM photos WHERE household_id = $1 AND NOT (picker_media_id = ANY($2::text[])) RETURNING storage_key',
    [householdId, keepMediaIds],
  )
  return rows.map((r) => r.storage_key)
}
