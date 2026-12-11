import { addDays, dayKey } from './dates'

export interface CalendarEvent {
  title: string
  location: string
  calendar: string
  /** Index of the source calendar, for colouring. */
  calendarIndex: number
  allDay: boolean
  /** ISO instant for timed events, "YYYY-MM-DD" for all-day events. */
  start: string
  /** ISO instant for timed events, exclusive "YYYY-MM-DD" for all-day events. */
  end: string
  /** Notes as plain text (Google's formatting and links flattened). */
  description: string
  organizer: string
  attendees: Attendee[]
  /** Video call link, when the event has one. */
  conference: string
  recurring: boolean
  /** The event's notifications from the Google Calendar API, including the calendar's defaults. */
  reminders: Reminder[]
  /** Family members tagged with @name in the notes, as indexes into the household's members. */
  members: number[]
}

/**
 * When a reminder goes off: `minutesBefore` the start (negative = after it),
 * or at a fixed instant (`at`, ISO).
 */
export type Reminder = { minutesBefore: number } | { at: string }

export type AttendeeStatus = 'accepted' | 'declined' | 'tentative' | 'needs-action'

export interface Attendee {
  name: string
  status: AttendeeStatus
}

export interface CalendarDay {
  date: string
  events: CalendarEvent[]
}

const MAX_DESCRIPTION = 4000
export const MAX_ATTENDEES = 50
export const MAX_REMINDERS = 10

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/**
 * Google Calendar notes may hold HTML. Flatten it to plain text: line breaks kept, links shown
 * as "text (url)", everything else dropped. The result is rendered as text, never as HTML.
 */
export function toPlainText(input: string): string {
  const text = input
    .replace(/\r\n?/g, '\n')
    .replace(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const inner = label.replace(/<[^>]*>/g, '').trim()
      return !inner || inner === href ? href : `${inner} (${href})`
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|ul|ol|h[1-6])>/gi, '\n') // <li> already starts its own line
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] === '#') {
        const n = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10)
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match
      }
      return ENTITIES[code.toLowerCase()] ?? match
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text.length > MAX_DESCRIPTION ? `${text.slice(0, MAX_DESCRIPTION).trimEnd()}…` : text
}

/** Days (keys) an event covers, as seen in `timeZone`. */
function coveredDays(event: CalendarEvent, timeZone: string): [string, string] {
  if (event.allDay) return [event.start, addDays(event.end, -1)]
  const start = new Date(event.start)
  const end = new Date(event.end)
  // An event ending exactly at midnight does not cover the following day.
  const last = end.getTime() > start.getTime() ? new Date(end.getTime() - 1) : start
  return [dayKey(start, timeZone), dayKey(last, timeZone)]
}

function sortKey(event: CalendarEvent): string {
  return event.allDay ? `0${event.start}` : `1${event.start}`
}

/** How far ahead the calendar can be browsed, in days. */
export const MAX_DAY_OFFSET = 90

/** One configured calendar, for the legend. */
export interface CalendarSource {
  /** Same as `CalendarEvent.calendarIndex`: the calendar's position in the configuration. */
  index: number
  name: string
  /** False when the calendar couldn't be loaded this time. */
  ok: boolean
}

export interface CalendarView {
  days: CalendarDay[]
  calendars: CalendarSource[]
  /** Set when there is nothing to show yet: the household hasn't picked any calendars. */
  notice?: 'no-calendars'
}

/** One calendar's events, already expanded, or null when it couldn't be loaded this time. */
export interface LoadedCalendar {
  name: string
  events: CalendarEvent[] | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The instants to ask a source for: a generous window around the days shown, since exact day
 * membership is decided per time zone afterwards.
 */
export function queryWindow(now: Date, startOffset: number, dayCount: number): { after: Date; before: Date } {
  return {
    after: new Date(now.getTime() + (startOffset - 2) * DAY_MS),
    before: new Date(now.getTime() + (startOffset + dayCount + 2) * DAY_MS),
  }
}

/**
 * Sort already-expanded events into `dayCount` days, starting `startOffset` days after the day
 * containing `now` in `timeZone` (0 = today). Calendars keep their position as their index (and
 * colour); one that is `null` is reported as not loaded while the others still show.
 */
export function buildViewFromEvents(
  loaded: LoadedCalendar[],
  now: Date,
  timeZone: string,
  dayCount = 3,
  startOffset = 0,
): CalendarView {
  const firstDay = addDays(dayKey(now, timeZone), startOffset)
  const days: CalendarDay[] = Array.from({ length: dayCount }, (_, i) => ({ date: addDays(firstDay, i), events: [] }))
  const lastDay = days[days.length - 1].date

  const calendars = loaded.map(({ name, events }, index): CalendarSource => {
    if (events === null) return { index, name, ok: false }
    for (const event of events) {
      const [from, to] = coveredDays(event, timeZone)
      if (to < firstDay || from > lastDay) continue
      for (const day of days) {
        if (day.date >= from && day.date <= to) day.events.push(event)
      }
    }
    return { index, name, ok: true }
  })

  for (const day of days) day.events.sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
  return { days, calendars }
}
