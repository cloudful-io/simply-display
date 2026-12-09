/** The calendar picker's rules, shared by the settings form (browser) and its action (server). */

/** At most this many calendars, one per legend colour, so no two calendars look the same. */
export const MAX_CALENDARS = 6

/** Ids from the picker form, in the order chosen: duplicates and blanks dropped. */
export function chosenCalendarIds(data: FormData): string[] {
  const ids = data.getAll('calendar').filter((v): v is string => typeof v === 'string' && v.trim() !== '')
  return [...new Set(ids)]
}
