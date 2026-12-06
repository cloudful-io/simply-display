import IcalExpander from 'ical-expander'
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
interface IcalEvent {
  summary?: string
  location?: string
  startDate: IcalTime
  endDate: IcalTime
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

function toEvent(
  item: IcalEvent,
  startDate: IcalTime,
  endDate: IcalTime,
  calendar: string,
  calendarIndex: number,
): CalendarEvent {
  const allDay = startDate.isDate
  const start = allDay ? startDate.toString().slice(0, 10) : startDate.toJSDate().toISOString()
  let end = allDay ? endDate.toString().slice(0, 10) : endDate.toJSDate().toISOString()
  if (allDay && end <= start) end = addDays(start, 1)
  if (!allDay && end < start) end = start
  return { title: item.summary?.trim() || '(No title)', location: item.location?.trim() ?? '', calendar, calendarIndex, allDay, start, end }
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

/**
 * Expand the given ICS feeds (including recurring events) into `dayCount` days
 * starting with the day containing `now` in `timeZone`.
 */
export function buildAgenda(feeds: string[], now: Date, timeZone: string, dayCount = 3): CalendarDay[] {
  const firstDay = dayKey(now, timeZone)
  const days: CalendarDay[] = Array.from({ length: dayCount }, (_, i) => ({ date: addDays(firstDay, i), events: [] }))
  const lastDay = days[days.length - 1].date

  // Query a generous window; exact day membership is decided per time zone below.
  const DAY = 24 * 60 * 60 * 1000
  const after = new Date(now.getTime() - 2 * DAY)
  const before = new Date(now.getTime() + (dayCount + 2) * DAY)

  feeds.forEach((ics, calendarIndex) => {
    const calendar = calendarName(ics, calendarIndex)
    // maxIterations 0 = unlimited; iteration still stops at `before`.
    const expander = new IcalExpander({ ics, maxIterations: 0, skipInvalidDates: true })
    const { events, occurrences } = expander.between(after, before) as unknown as {
      events: IcalEvent[]
      occurrences: IcalOccurrence[]
    }
    const all = [
      ...events.map((e) => toEvent(e, e.startDate, e.endDate, calendar, calendarIndex)),
      ...occurrences.map((o) => toEvent(o.item, o.startDate, o.endDate, calendar, calendarIndex)),
    ]
    for (const event of all) {
      const [from, to] = coveredDays(event, timeZone)
      if (to < firstDay || from > lastDay) continue
      for (const day of days) {
        if (day.date >= from && day.date <= to) day.events.push(event)
      }
    }
  })

  for (const day of days) day.events.sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
  return days
}

export function isAllowedCalendarUrl(raw: string): boolean {
  try {
    return new URL(raw).protocol === 'https:'
  } catch {
    return false
  }
}

export async function fetchFeeds(urls: string[]): Promise<string[]> {
  return Promise.all(
    urls.map(async (url, i) => {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error(`Calendar ${i + 1} request failed with status ${res.status}`)
      return res.text()
    }),
  )
}
