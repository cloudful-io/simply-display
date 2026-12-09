import IcalExpander from 'ical-expander'
import { addDays, dayKey } from './dates'
import { extractMemberTags, type FamilyMember } from './family'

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
  /**
   * Reminders. From an iCal feed, only the alarms it carries (Google leaves out the notifications set
   * in Google itself); from the Google Calendar API, the event's notifications, including the calendar's defaults.
   */
  reminders: Reminder[]
  /** Family members tagged with @name in the notes, as indexes into FAMILY_MEMBERS. */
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

// Minimal shape of the ical.js objects we read (ical.js 1.x ships no types).
interface IcalTime {
  isDate: boolean
  toJSDate(): Date
  toString(): string
}
interface IcalProperty {
  getParameter(name: string): string | undefined
  getFirstValue(): unknown
}
interface IcalEvent {
  summary?: string
  location?: string
  description?: string
  attendees?: IcalProperty[]
  startDate: IcalTime
  endDate: IcalTime
  isRecurring(): boolean
  isRecurrenceException(): boolean
  component: IcalComponent
}
interface IcalComponent {
  getFirstProperty(name: string): IcalProperty | null
  getFirstPropertyValue(name: string): unknown
  getAllSubcomponents(name: string): IcalComponent[]
}
/** A relative TRIGGER value (ical.js Duration). */
interface IcalDuration {
  toSeconds(): number
}
interface IcalOccurrence {
  item: IcalEvent
  startDate: IcalTime
  endDate: IcalTime
}

function calendarName(ics: string, index: number): string {
  const match = ics.match(/^X-WR-CALNAME:(.*)$/m)
  return match ? match[1].trim().replace(/\\,/g, ',') : `Calendar ${index + 1}`
}

const MAX_DESCRIPTION = 4000
export const MAX_ATTENDEES = 50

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

function personName(prop: IcalProperty | null | undefined): string {
  if (!prop) return ''
  const cn = prop.getParameter('cn')?.trim()
  if (cn) return cn
  return String(prop.getFirstValue() ?? '').replace(/^mailto:/i, '').trim()
}

function attendeeStatus(raw: string | undefined): AttendeeStatus {
  switch ((raw ?? '').toUpperCase()) {
    case 'ACCEPTED':
      return 'accepted'
    case 'DECLINED':
      return 'declined'
    case 'TENTATIVE':
      return 'tentative'
    default:
      return 'needs-action'
  }
}

function eventDetails(item: IcalEvent, family: FamilyMember[]) {
  const tagged = extractMemberTags(toPlainText(item.description ?? ''), family)
  const attendees = (item.attendees ?? [])
    .map((a) => ({ name: personName(a), status: attendeeStatus(a.getParameter('partstat')) }))
    .filter((a) => a.name)
    .slice(0, MAX_ATTENDEES)
  const conference = String(item.component.getFirstPropertyValue('x-google-conference') ?? '').trim()
  return {
    description: tagged.text,
    members: tagged.members,
    organizer: personName(item.component.getFirstProperty('organizer')),
    attendees,
    conference: /^https:\/\//i.test(conference) ? conference : '',
    // A moved occurrence (exception) is still part of a repeating series.
    recurring: item.isRecurring() || item.isRecurrenceException(),
  }
}

export const MAX_REMINDERS = 10
// Apple Calendar marks "no alert" with ACTION:NONE and a fixed trigger in 1976; skip anything that old.
const EARLIEST_REMINDER = Date.UTC(2000, 0, 1)

/** The event's alarms, as minutes before this occurrence's start or fixed instants. */
function reminders(item: IcalEvent, startDate: IcalTime, endDate: IcalTime): Reminder[] {
  const out: Reminder[] = []
  const seen = new Set<string>()
  for (const alarm of item.component.getAllSubcomponents('valarm')) {
    if (String(alarm.getFirstPropertyValue('action') ?? '').toUpperCase() === 'NONE') continue
    const trigger = alarm.getFirstProperty('trigger')
    const value = trigger?.getFirstValue()
    if (!trigger || !value) continue
    let reminder: Reminder
    if (typeof (value as IcalDuration).toSeconds === 'function') {
      let seconds = (value as IcalDuration).toSeconds()
      // Usually relative to the start; RELATED=END counts from the end instead.
      if (trigger.getParameter('related')?.toUpperCase() === 'END') {
        seconds += (endDate.toJSDate().getTime() - startDate.toJSDate().getTime()) / 1000
      }
      reminder = { minutesBefore: Math.round(-seconds / 60) }
    } else if (typeof (value as IcalTime).toJSDate === 'function') {
      const at = (value as IcalTime).toJSDate()
      if (Number.isNaN(at.getTime()) || at.getTime() < EARLIEST_REMINDER) continue
      reminder = { at: at.toISOString() }
    } else {
      continue
    }
    const key = JSON.stringify(reminder)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(reminder)
    if (out.length === MAX_REMINDERS) break
  }
  // Earliest reminder first.
  const sortValue = (r: Reminder) =>
    'at' in r ? new Date(r.at).getTime() : startDate.toJSDate().getTime() - r.minutesBefore * 60_000
  return out.sort((a, b) => sortValue(a) - sortValue(b))
}

function toEvent(
  item: IcalEvent,
  startDate: IcalTime,
  endDate: IcalTime,
  calendar: string,
  calendarIndex: number,
  family: FamilyMember[],
): CalendarEvent {
  const allDay = startDate.isDate
  const start = allDay ? startDate.toString().slice(0, 10) : startDate.toJSDate().toISOString()
  let end = allDay ? endDate.toString().slice(0, 10) : endDate.toJSDate().toISOString()
  if (allDay && end <= start) end = addDays(start, 1)
  if (!allDay && end < start) end = start
  return {
    title: item.summary?.trim() || '(No title)',
    location: item.location?.trim() ?? '',
    calendar,
    calendarIndex,
    allDay,
    start,
    end,
    ...eventDetails(item, family),
    reminders: reminders(item, startDate, endDate),
  }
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
  /** False when the feed couldn't be fetched or read this time. */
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

/** Expand one ICS feed's events (including recurring ones) between two instants. Throws if it can't be read. */
function expandFeed(
  ics: string,
  calendar: string,
  calendarIndex: number,
  after: Date,
  before: Date,
  family: FamilyMember[],
): CalendarEvent[] {
  // maxIterations 0 = unlimited; iteration still stops at `before`.
  const expander = new IcalExpander({ ics, maxIterations: 0, skipInvalidDates: true })
  const { events, occurrences } = expander.between(after, before) as unknown as {
    events: IcalEvent[]
    occurrences: IcalOccurrence[]
  }
  return [
    ...events.map((e) => toEvent(e, e.startDate, e.endDate, calendar, calendarIndex, family)),
    ...occurrences.map((o) => toEvent(o.item, o.startDate, o.endDate, calendar, calendarIndex, family)),
  ]
}

/**
 * Expand the given ICS feeds (including recurring events) into `dayCount` days, starting
 * `startOffset` days after the day containing `now` in `timeZone` (0 = today).
 * A feed that is `null` (couldn't be fetched) or can't be read is skipped and reported
 * in `calendars`; the others still show. Indexes stay fixed, so colours never shift.
 */
export function buildCalendarView(
  feeds: (string | null)[],
  now: Date,
  timeZone: string,
  dayCount = 3,
  startOffset = 0,
  family: FamilyMember[] = [],
): CalendarView {
  const { after, before } = queryWindow(now, startOffset, dayCount)
  const loaded = feeds.map((ics, calendarIndex): LoadedCalendar => {
    if (ics === null) return { name: `Calendar ${calendarIndex + 1}`, events: null }
    const name = calendarName(ics, calendarIndex)
    try {
      return { name, events: expandFeed(ics, name, calendarIndex, after, before, family) }
    } catch (error) {
      console.error(`calendar ${calendarIndex + 1}: could not read feed`, error)
      return { name, events: null }
    }
  })
  return buildViewFromEvents(loaded, now, timeZone, dayCount, startOffset)
}

/** Days only; see `buildCalendarView`. */
export function buildAgenda(feeds: (string | null)[], now: Date, timeZone: string, dayCount = 3, startOffset = 0): CalendarDay[] {
  return buildCalendarView(feeds, now, timeZone, dayCount, startOffset).days
}

export function isAllowedCalendarUrl(raw: string): boolean {
  try {
    return new URL(raw).protocol === 'https:'
  } catch {
    return false
  }
}

/** A stalled feed counts as failed after this long, so the others aren't held up. */
const FEED_TIMEOUT_MS = 10_000

/** Fetch every feed; one that fails comes back as `null` so the others still show. */
export async function fetchFeeds(urls: string[]): Promise<(string | null)[]> {
  const results = await Promise.allSettled(
    urls.map(async (url, i) => {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(FEED_TIMEOUT_MS) })
      if (!res.ok) throw new Error(`Calendar ${i + 1} request failed with status ${res.status}`)
      return res.text()
    }),
  )
  return results.map((r, i) => {
    if (r.status === 'fulfilled') return r.value
    console.error(`calendar ${i + 1}:`, r.reason)
    return null
  })
}
