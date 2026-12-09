/** The Google access household mode asks for beyond sign-in. Read-only: nothing that can change a calendar. */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
] as const

export function hasCalendarScopes(scopes: readonly string[]): boolean {
  return CALENDAR_SCOPES.every((s) => scopes.includes(s))
}
