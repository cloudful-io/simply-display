import type { Attendee, CalendarEvent, Reminder } from './calendar'
import { addDays } from './dates'

interface Options {
  locale?: string
  /** Defaults to the viewer's time zone. */
  timeZone?: string
}

function fmt(options: Intl.DateTimeFormatOptions, { locale, timeZone }: Options) {
  return new Intl.DateTimeFormat(locale ? [locale] : [], { ...options, timeZone })
}

// All-day dates are calendar dates, so format them at noon UTC to avoid any day shift.
const allDayDate = (key: string) => new Date(`${key}T12:00:00Z`)

/** "Sunday, December 6 · 2:00 – 3:00 PM", "Fri, Dec 4 – Sun, Dec 6 · All day", … */
export function formatEventWhen(event: CalendarEvent, options: Options = {}): string {
  if (event.allDay) {
    const last = addDays(event.end, -1)
    if (last <= event.start) {
      return `${fmt({ weekday: 'long', month: 'long', day: 'numeric' }, { ...options, timeZone: 'UTC' }).format(allDayDate(event.start))} · All day`
    }
    const range = fmt({ weekday: 'short', month: 'short', day: 'numeric' }, { ...options, timeZone: 'UTC' }).formatRange(
      allDayDate(event.start),
      allDayDate(last),
    )
    return `${range} · All day`
  }
  const start = new Date(event.start)
  const end = new Date(event.end)
  const day = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, options)
  if (day.format(start) === day.format(end) || end.getTime() <= start.getTime()) {
    const date = fmt({ weekday: 'long', month: 'long', day: 'numeric' }, options).format(start)
    const time =
      end.getTime() > start.getTime()
        ? fmt({ hour: 'numeric', minute: '2-digit' }, options).formatRange(start, end)
        : fmt({ hour: 'numeric', minute: '2-digit' }, options).format(start)
    return `${date} · ${time}`
  }
  return fmt({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, options).formatRange(start, end)
}

const STATUS_ORDER: Attendee['status'][] = ['accepted', 'tentative', 'needs-action', 'declined']
const STATUS_WORD: Record<Attendee['status'], string> = {
  accepted: 'yes',
  tentative: 'maybe',
  'needs-action': 'awaiting',
  declined: 'no',
}

/** "4 guests · 2 yes, 1 maybe, 1 no" (empty for no guests). */
export function summarizeGuests(attendees: Attendee[]): string {
  if (attendees.length === 0) return ''
  const counts = STATUS_ORDER.map((status) => [status, attendees.filter((a) => a.status === status).length] as const)
    .filter(([, n]) => n > 0)
    .map(([status, n]) => `${n} ${STATUS_WORD[status]}`)
  return `${attendees.length} ${attendees.length === 1 ? 'guest' : 'guests'} · ${counts.join(', ')}`
}

/** Guests sorted the way people scan them: yes, maybe, awaiting, no; then by name. */
export function sortGuests(attendees: Attendee[]): Attendee[] {
  return [...attendees].sort(
    (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.name.localeCompare(b.name),
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** 90 → "1 hour 30 minutes", 1440 → "1 day", 10080 → "1 week". */
function spanLabel(minutes: number): string {
  if (minutes > 0 && minutes % 10080 === 0) return plural(minutes / 10080, 'week')
  if (minutes > 0 && minutes % 1440 === 0) return plural(minutes / 1440, 'day')
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return plural(rest, 'minute')
  return rest === 0 ? plural(hours, 'hour') : `${plural(hours, 'hour')} ${plural(rest, 'minute')}`
}

/**
 * "15 minutes before", "At the start", "9:00 AM the day before" (all-day events),
 * or a fixed date and time.
 */
export function formatReminder(reminder: Reminder, event: CalendarEvent, options: Options = {}): string {
  if ('at' in reminder) {
    return fmt({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, options).format(
      new Date(reminder.at),
    )
  }
  const before = reminder.minutesBefore
  if (event.allDay) {
    // All-day events start at midnight, so an offset is really a time on some day.
    const afterMidnight = -before
    const dayOffset = Math.floor(afterMidnight / 1440)
    const clock = fmt({ hour: 'numeric', minute: '2-digit' }, { ...options, timeZone: 'UTC' }).format(
      new Date(Date.UTC(2000, 0, 1, 0, afterMidnight - dayOffset * 1440)),
    )
    if (dayOffset === 0) return `${clock} on the day`
    if (dayOffset === -1) return `${clock} the day before`
    return dayOffset < 0 ? `${clock}, ${-dayOffset} days before` : `${clock}, ${plural(dayOffset, 'day')} after`
  }
  if (before === 0) return 'At the start'
  return before > 0 ? `${spanLabel(before)} before` : `${spanLabel(-before)} after the start`
}
