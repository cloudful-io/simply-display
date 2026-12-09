/**
 * The Calendars part of the settings page (household mode): whether Google calendar access is
 * connected, the owner's calendars to choose from, and saving the choice.
 */
import { MAX_CALENDARS } from './calendarChoice'
import { encryptionKey } from './crypto'
import { listCalendars, replaceGoogleCalendars } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import { fetchCalendarList, GoogleAccessError, withAccessToken, type GoogleCalendarChoice } from './googleCalendar'
import { householdGoogle } from './householdCalendar'

export type CalendarSettings =
  /** ENCRYPTION_KEY isn't set, so a refresh token couldn't be stored. */
  | { status: 'misconfigured' }
  | { status: 'not-connected' }
  /** Google no longer accepts the grant: the owner needs to connect again. */
  | { status: 'reconnect'; chosen: string[] }
  /** Google couldn't be reached just now. */
  | { status: 'unavailable'; chosen: string[] }
  | {
      status: 'connected'
      /** The owner's calendars: the chosen ones first, in the chosen order, then the rest. */
      choices: GoogleCalendarChoice[]
      chosen: string[]
      /** Names of chosen calendars Google no longer lists; saving drops them. */
      missing: string[]
    }

type Fetch = typeof fetch

export async function loadCalendarSettings(
  db: Db,
  householdId: HouseholdId,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: Fetch = fetch,
): Promise<CalendarSettings> {
  if (!encryptionKey(env)) return { status: 'misconfigured' }
  const saved = (await listCalendars(db, householdId)).filter((c) => c.source === 'google' && c.googleCalendarId)
  const google = await householdGoogle(db, householdId, env)
  if (!google) return saved.length ? { status: 'reconnect', chosen: saved.map((c) => c.displayName) } : { status: 'not-connected' }
  let list: GoogleCalendarChoice[]
  try {
    list = await withAccessToken(google, (token) => fetchCalendarList(token, fetchImpl), fetchImpl)
  } catch (error) {
    if (error instanceof GoogleAccessError) return { status: 'reconnect', chosen: saved.map((c) => c.displayName) }
    console.error('calendar settings:', error)
    return { status: 'unavailable', chosen: saved.map((c) => c.displayName) }
  }
  const byId = new Map(list.map((c) => [c.id, c]))
  const chosen = saved.filter((c) => byId.has(c.googleCalendarId!)).map((c) => c.googleCalendarId!)
  const chosenSet = new Set(chosen)
  return {
    status: 'connected',
    choices: [...chosen.map((id) => byId.get(id)!), ...list.filter((c) => !chosenSet.has(c.id))],
    chosen,
    missing: saved.filter((c) => !byId.has(c.googleCalendarId!)).map((c) => c.displayName),
  }
}

export type SaveCalendarsResult = { ok: true; count: number } | { ok: false; message: string; reconnect?: true }

/**
 * Saves the chosen calendars in order. Names come from Google's list, not the form, and an id that
 * isn't one of the owner's calendars is refused.
 */
export async function saveCalendarChoice(
  db: Db,
  householdId: HouseholdId,
  ids: string[],
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: Fetch = fetch,
): Promise<SaveCalendarsResult> {
  if (ids.length > MAX_CALENDARS) return { ok: false, message: `Choose at most ${MAX_CALENDARS} calendars.` }
  const google = await householdGoogle(db, householdId, env)
  if (!google) return { ok: false, message: 'Connect Google Calendar first.', reconnect: true }
  let list: GoogleCalendarChoice[]
  try {
    list = await withAccessToken(google, (token) => fetchCalendarList(token, fetchImpl), fetchImpl)
  } catch (error) {
    if (error instanceof GoogleAccessError) {
      return { ok: false, message: 'Google access has stopped working. Reconnect Google, then save again.', reconnect: true }
    }
    console.error('calendar settings:', error)
    return { ok: false, message: 'Couldn’t reach Google. Nothing was saved; try again shortly.' }
  }
  const byId = new Map(list.map((c) => [c.id, c]))
  if (!ids.every((id) => byId.has(id))) return { ok: false, message: 'One of those calendars is no longer in your Google account. Reload and try again.' }
  await replaceGoogleCalendars(
    db,
    householdId,
    ids.map((id) => ({ googleCalendarId: id, displayName: byId.get(id)!.name })),
  )
  return { ok: true, count: ids.length }
}
