/**
 * A household's calendar view (household mode): its picked Google calendars, fetched through the
 * owner's Google grant, in the order the owner chose.
 */
import { buildViewFromEvents, type CalendarEvent, type CalendarView, type LoadedCalendar } from './calendar'
import { decryptSecret } from './crypto'
import { getGoogleGrant, listCalendars } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import type { FamilyMember } from './family'
import { cachedEvents, GoogleAccessError, hasCalendarScopes, mapGoogleEvent, type HouseholdGoogle } from './googleCalendar'

/**
 * The owner's Google access, ready to use, or null if they haven't granted the access `granted` checks
 * for (calendar access by default). The refresh token is only decrypted when a new access token is needed.
 */
export async function householdGoogle(
  db: Db,
  householdId: HouseholdId,
  env: NodeJS.ProcessEnv = process.env,
  granted: (scopes: readonly string[]) => boolean = hasCalendarScopes,
): Promise<HouseholdGoogle | null> {
  const grant = await getGoogleGrant(db, householdId)
  if (!grant || !granted(grant.scopes)) return null
  return {
    grantKey: `${householdId}\n${grant.updatedAt.getTime()}`,
    refreshToken: () => decryptSecret(grant.encryptedRefreshToken, env),
    client: { clientId: env.GOOGLE_CLIENT_ID ?? '', clientSecret: env.GOOGLE_CLIENT_SECRET ?? '' },
  }
}

/**
 * The view for one page. A calendar that fails on its own is marked as not loaded; if Google no
 * longer accepts the owner's grant, this throws GoogleAccessError instead, so the tablet keeps what
 * it last showed.
 */
export async function householdCalendarView(
  db: Db,
  householdId: HouseholdId,
  input: { now: Date; timeZone: string; dayCount: number; offset: number; family: FamilyMember[]; fetchImpl?: typeof fetch },
  env: NodeJS.ProcessEnv = process.env,
): Promise<CalendarView> {
  const { now, timeZone, dayCount, offset, family, fetchImpl } = input
  // iCal addresses per household aren't offered yet; only Google calendars are shown.
  const calendars = (await listCalendars(db, householdId)).filter((c) => c.source === 'google' && c.googleCalendarId)
  if (calendars.length === 0) return { ...buildViewFromEvents([], now, timeZone, dayCount, offset), notice: 'no-calendars' }

  const google = await householdGoogle(db, householdId, env)
  if (!google) throw new GoogleAccessError('Calendar access has not been granted')

  const results = await Promise.allSettled(calendars.map((c) => cachedEvents(google, c.googleCalendarId!, now, fetchImpl)))
  const accessError = results.find((r) => r.status === 'rejected' && r.reason instanceof GoogleAccessError)
  if (accessError) throw (accessError as PromiseRejectedResult).reason

  const loaded = results.map((result, calendarIndex): LoadedCalendar => {
    const calendar = calendars[calendarIndex].displayName
    if (result.status === 'rejected') {
      console.error(`calendar ${calendarIndex + 1}:`, result.reason)
      return { name: calendar, events: null }
    }
    const { items, defaultReminders } = result.value
    const events = items
      .map((item) => mapGoogleEvent(item, { calendar, calendarIndex, family, defaultReminders }))
      .filter((e): e is CalendarEvent => e !== null)
    return { name: calendar, events }
  })
  return buildViewFromEvents(loaded, now, timeZone, dayCount, offset)
}
