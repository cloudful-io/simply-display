/**
 * The Google Calendar API, for household mode: refreshing the owner's access token, listing their
 * calendars, fetching events (recurring events expanded by Google) and mapping them to
 * `CalendarEvent`. Responses are cached per household for about a minute, so several tablets
 * refreshing at once cost one request per calendar.
 */
import { MAX_ATTENDEES, MAX_DAY_OFFSET, MAX_REMINDERS, toPlainText, type AttendeeStatus, type CalendarEvent, type Reminder } from './calendar'
import { extractMemberTags, type FamilyMember } from './family'

export { CALENDAR_SCOPES, hasCalendarScopes } from './googleScopes'

/**
 * Google no longer accepts the owner's grant (revoked, expired, or calendar access unticked): only
 * the owner reconnecting fixes it.
 */
export class GoogleAccessError extends Error {
  constructor(message = 'Google access was revoked or has expired') {
    super(message)
    this.name = 'GoogleAccessError'
  }
}

type Fetch = typeof fetch

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/calendar/v3'
/** Like the iCal feeds: a stalled request counts as failed after this long. */
const REQUEST_TIMEOUT_MS = 10_000

// ---------- Access tokens ----------

export interface AccessToken {
  token: string
  /** Epoch milliseconds. */
  expiresAt: number
}

/** A short-lived access token from the owner's refresh token. Throws GoogleAccessError if Google refuses the grant. */
export async function refreshAccessToken(
  refreshToken: string,
  client: { clientId: string; clientSecret: string },
  now = Date.now(),
  fetchImpl: Fetch = fetch,
): Promise<AccessToken> {
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !body.access_token) {
    if (body.error === 'invalid_grant') throw new GoogleAccessError()
    throw new Error(`Google token refresh failed with status ${res.status}`)
  }
  return { token: body.access_token, expiresAt: now + (body.expires_in ?? 3600) * 1000 }
}

const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'

/**
 * Revokes the owner's grant with Google, which also ends access through any token issued from it.
 * A token Google no longer knows (revoked already, or expired) counts as revoked. Throws on anything else.
 */
export async function revokeGoogleToken(refreshToken: string, fetchImpl: Fetch = fetch): Promise<void> {
  const res = await fetchImpl(REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: refreshToken }),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (res.ok) return
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (res.status === 400 && body.error === 'invalid_token') return
  throw new Error(`Google token revocation failed with status ${res.status}${body.error ? ` (${body.error})` : ''}`)
}

/** A GET on the Calendar API. 401 and a missing scope are GoogleAccessError; other failures plain errors. */
async function apiGet<T>(path: string, params: Record<string, string>, accessToken: string, fetchImpl: Fetch): Promise<T> {
  const url = `${API}${path}?${new URLSearchParams(params)}`
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (res.ok) return (await res.json()) as T
  const body = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } }
  const reason = body.error?.errors?.[0]?.reason
  if (res.status === 401) throw new ApiUnauthorized()
  if (res.status === 403 && (reason === 'insufficientPermissions' || /scope/i.test(body.error?.message ?? ''))) {
    throw new GoogleAccessError('Calendar access was not granted')
  }
  throw new Error(`Google Calendar request failed with status ${res.status}${reason ? ` (${reason})` : ''}`)
}

/** The access token was refused: `withAccessToken` gets a new one and tries once more. Thrown by any Google API client here. */
export class ApiUnauthorized extends Error {
  constructor() {
    super('Google refused the access token')
  }
}

// ---------- Calendar list ----------

export interface GoogleCalendarChoice {
  id: string
  name: string
  primary: boolean
}

interface CalendarListResponse {
  items?: { id?: string; summary?: string; summaryOverride?: string; primary?: boolean }[]
  nextPageToken?: string
}

const MAX_PAGES = 5
/** Calendar names are shown in the legend; a very long one is cut. */
const MAX_NAME = 80

/** The owner's calendars (that they can at least read), their main calendar first. */
export async function fetchCalendarList(accessToken: string, fetchImpl: Fetch = fetch): Promise<GoogleCalendarChoice[]> {
  const out: GoogleCalendarChoice[] = []
  let pageToken: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await apiGet<CalendarListResponse>(
      '/users/me/calendarList',
      {
        minAccessRole: 'reader',
        maxResults: '250',
        fields: 'nextPageToken,items(id,summary,summaryOverride,primary)',
        ...(pageToken ? { pageToken } : {}),
      },
      accessToken,
      fetchImpl,
    )
    for (const item of body.items ?? []) {
      if (!item.id) continue
      out.push({ id: item.id, name: (item.summaryOverride || item.summary || item.id).trim().slice(0, MAX_NAME), primary: item.primary === true })
    }
    pageToken = body.nextPageToken
    if (!pageToken) break
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary))
}

// ---------- Events ----------

interface GoogleTime {
  date?: string
  dateTime?: string
}

interface GoogleReminder {
  method?: string
  minutes?: number
}

/** The fields of an events.list item that are read (see EVENT_FIELDS). */
export interface GoogleEvent {
  status?: string
  eventType?: string
  summary?: string
  location?: string
  description?: string
  start?: GoogleTime
  end?: GoogleTime
  recurringEventId?: string
  recurrence?: string[]
  organizer?: { displayName?: string; email?: string }
  attendees?: { displayName?: string; email?: string; responseStatus?: string }[]
  hangoutLink?: string
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] }
  reminders?: { useDefault?: boolean; overrides?: GoogleReminder[] }
}

/** One calendar's events, as fetched: kept raw so the cache can serve any page and any family. */
export interface GoogleEventsPage {
  items: GoogleEvent[]
  /** The calendar's default notifications, which events with `reminders.useDefault` get. */
  defaultReminders: GoogleReminder[]
}

const EVENT_FIELDS =
  'nextPageToken,defaultReminders,items(status,eventType,summary,location,description,start,end,recurringEventId,recurrence,' +
  'organizer(displayName,email),attendees(displayName,email,responseStatus),hangoutLink,' +
  'conferenceData(entryPoints(entryPointType,uri)),reminders)'

/** Events between two instants, with each occurrence of a repeating event listed on its own. */
export async function fetchEvents(
  accessToken: string,
  calendarId: string,
  timeMin: Date,
  timeMax: Date,
  fetchImpl: Fetch = fetch,
): Promise<GoogleEventsPage> {
  const items: GoogleEvent[] = []
  let defaultReminders: GoogleReminder[] = []
  let pageToken: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await apiGet<{ items?: GoogleEvent[]; defaultReminders?: GoogleReminder[]; nextPageToken?: string }>(
      `/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        singleEvents: 'true',
        orderBy: 'startTime',
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        maxResults: '2500',
        fields: EVENT_FIELDS,
        ...(pageToken ? { pageToken } : {}),
      },
      accessToken,
      fetchImpl,
    )
    items.push(...(body.items ?? []))
    if (page === 0) defaultReminders = body.defaultReminders ?? []
    pageToken = body.nextPageToken
    if (!pageToken) break
  }
  return { items, defaultReminders }
}

function attendeeStatus(raw: string | undefined): AttendeeStatus {
  switch (raw) {
    case 'accepted':
      return 'accepted'
    case 'declined':
      return 'declined'
    case 'tentative':
      return 'tentative'
    default:
      return 'needs-action'
  }
}

function videoLink(event: GoogleEvent): string {
  const link = event.hangoutLink || event.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri || ''
  return /^https:\/\//i.test(link) ? link : ''
}

/**
 * The event's notifications as reminders: its own, or the calendar's defaults when it uses them.
 * An email and a pop-up at the same time count once. Earliest first.
 *
 * Google's default notifications for all-day events aren't available through the API, so an
 * all-day event that uses the defaults shows none.
 */
function reminders(event: GoogleEvent, allDay: boolean, defaults: GoogleReminder[]): Reminder[] {
  const source = event.reminders?.useDefault ? (allDay ? [] : defaults) : (event.reminders?.overrides ?? [])
  const minutes = [...new Set(source.map((r) => r.minutes).filter((m): m is number => typeof m === 'number' && Number.isFinite(m)))]
  return minutes
    .sort((a, b) => b - a)
    .slice(0, MAX_REMINDERS)
    .map((m) => ({ minutesBefore: m }))
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** One API event as a `CalendarEvent`; null for cancelled events, working-location entries and bad times. */
export function mapGoogleEvent(
  event: GoogleEvent,
  context: { calendar: string; calendarIndex: number; family: FamilyMember[]; defaultReminders: GoogleReminder[] },
): CalendarEvent | null {
  if (event.status === 'cancelled' || event.eventType === 'workingLocation') return null
  let start: string
  let end: string
  const allDay = Boolean(event.start?.date)
  if (allDay) {
    start = event.start!.date!
    end = event.end?.date ?? ''
    if (!DATE.test(start)) return null
    if (!DATE.test(end) || end <= start) end = addOneDay(start)
  } else {
    const s = new Date(event.start?.dateTime ?? '')
    const e = new Date(event.end?.dateTime ?? '')
    if (Number.isNaN(s.getTime())) return null
    start = s.toISOString()
    end = Number.isNaN(e.getTime()) || e < s ? start : e.toISOString()
  }
  const tagged = extractMemberTags(toPlainText(event.description ?? ''), context.family)
  const attendees = (event.attendees ?? [])
    .map((a) => ({ name: (a.displayName || a.email || '').trim(), status: attendeeStatus(a.responseStatus) }))
    .filter((a) => a.name)
    .slice(0, MAX_ATTENDEES)
  return {
    title: event.summary?.trim() || '(No title)',
    location: event.location?.trim() ?? '',
    calendar: context.calendar,
    calendarIndex: context.calendarIndex,
    allDay,
    start,
    end,
    description: tagged.text,
    members: tagged.members,
    organizer: (event.organizer?.displayName || event.organizer?.email || '').trim(),
    attendees,
    conference: videoLink(event),
    recurring: Boolean(event.recurringEventId || event.recurrence?.length),
    reminders: reminders(event, allDay, context.defaultReminders),
  }
}

function addOneDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

// ---------- Cache ----------

/** How long a household's calendar responses are reused. */
export const CACHE_MS = 60_000
const MAX_CACHE_ENTRIES = 2000

/**
 * Remembers results for a while and shares a request already under way. Failures are remembered too
 * (so a broken calendar isn't asked again on every request) unless `keepFailures` is false.
 */
export class TtlCache<T> {
  private entries = new Map<string, { expires: number; value: Promise<T> }>()

  constructor(
    private ttlMs: number,
    private options: { keepFailures?: boolean; maxEntries?: number } = {},
  ) {}

  get(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
    const hit = this.entries.get(key)
    if (hit && hit.expires > now) return hit.value
    if (this.entries.size >= this.maxEntries) this.prune(now)
    const value = load()
    const entry = { expires: now + this.ttlMs, value }
    // A rejection is handled by whoever awaits it; this only forgets it (if asked) and stops an unhandled-rejection warning.
    value.catch(() => {
      if (this.options.keepFailures === false && this.entries.get(key) === entry) this.entries.delete(key)
    })
    this.entries.set(key, entry)
    return value
  }

  private get maxEntries() {
    return this.options.maxEntries ?? MAX_CACHE_ENTRIES
  }

  delete(key: string) {
    this.entries.delete(key)
  }

  private prune(now: number) {
    for (const [key, entry] of this.entries) if (entry.expires <= now) this.entries.delete(key)
    // Still full: drop the oldest (a Map keeps insertion order).
    for (const key of this.entries.keys()) {
      if (this.entries.size < this.maxEntries) break
      this.entries.delete(key)
    }
  }
}

/**
 * The window every request fetches, whatever page it shows: a couple of days back to past the last
 * page. One fetch per calendar then serves every tablet, page and time zone for a minute.
 */
export function cacheWindow(now: Date): { timeMin: Date; timeMax: Date } {
  const DAY = 24 * 60 * 60 * 1000
  return { timeMin: new Date(now.getTime() - 3 * DAY), timeMax: new Date(now.getTime() + (MAX_DAY_OFFSET + 6) * DAY) }
}

// ---------- A household's calendars ----------

export interface HouseholdGoogle {
  /** Changes when the owner reconnects, so nothing cached under the old grant is reused. */
  grantKey: string
  refreshToken: () => string
  client: { clientId: string; clientSecret: string }
}

// Access tokens last an hour; a failed refresh is tried again on the next request.
const accessTokens = new TtlCache<AccessToken>(50 * 60 * 1000, { keepFailures: false })
const eventPages = new TtlCache<GoogleEventsPage>(CACHE_MS)

/** Calls `call` with a valid access token, getting a new one once if Google refuses the cached one. */
export async function withAccessToken<T>(
  google: HouseholdGoogle,
  call: (token: string) => Promise<T>,
  fetchImpl: Fetch = fetch,
): Promise<T> {
  const key = google.grantKey
  const get = () => accessTokens.get(key, () => refreshAccessToken(google.refreshToken(), google.client, Date.now(), fetchImpl))
  let token = await get()
  if (token.expiresAt - 60_000 < Date.now()) {
    accessTokens.delete(key)
    token = await get()
  }
  try {
    return await call(token.token)
  } catch (error) {
    if (!(error instanceof ApiUnauthorized)) throw error
    accessTokens.delete(key)
    try {
      return await call((await get()).token)
    } catch (retryError) {
      throw retryError instanceof ApiUnauthorized ? new GoogleAccessError() : retryError
    }
  }
}

/** One calendar's events for the cache window, from the cache when it's fresh. */
export function cachedEvents(google: HouseholdGoogle, calendarId: string, now: Date, fetchImpl: Fetch = fetch): Promise<GoogleEventsPage> {
  return eventPages.get(`${google.grantKey}\n${calendarId}`, () => {
    const { timeMin, timeMax } = cacheWindow(now)
    return withAccessToken(google, (token) => fetchEvents(token, calendarId, timeMin, timeMax, fetchImpl), fetchImpl)
  })
}
