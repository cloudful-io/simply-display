import { describe, expect, it } from 'vitest'
import type { CalendarEvent } from '@/lib/calendar'
import { formatEventWhen, formatReminder, sortGuests, summarizeGuests } from '@/lib/eventFormat'

const base: CalendarEvent = {
  title: 'x',
  location: '',
  calendar: 'Home',
  calendarIndex: 0,
  allDay: false,
  start: '',
  end: '',
  description: '',
  organizer: '',
  attendees: [],
  conference: '',
  recurring: false,
  reminders: [],
  members: [],
}
const ny = { locale: 'en-US', timeZone: 'America/New_York' }
const when = (e: Partial<CalendarEvent>) => formatEventWhen({ ...base, ...e }, ny).replace(/ | /g, ' ')

describe('formatEventWhen', () => {
  it('formats a timed event within one day', () => {
    expect(when({ start: '2026-12-06T19:00:00.000Z', end: '2026-12-06T20:00:00.000Z' })).toBe('Sunday, December 6 · 2:00 – 3:00 PM')
  })

  it('formats a timed event that crosses midnight', () => {
    expect(when({ start: '2026-12-06T00:00:00.000Z', end: '2026-12-06T06:00:00.000Z' })).toBe('Sat, Dec 5, 7:00 PM – Sun, Dec 6, 1:00 AM')
  })

  it('formats all-day events without shifting the date', () => {
    expect(when({ allDay: true, start: '2026-12-06', end: '2026-12-07' })).toBe('Sunday, December 6 · All day')
    expect(when({ allDay: true, start: '2026-12-04', end: '2026-12-07' })).toBe('Fri, Dec 4 – Sun, Dec 6 · All day')
  })
})

describe('guests', () => {
  const guests = [
    { name: 'Zoe', status: 'declined' as const },
    { name: 'Bo', status: 'needs-action' as const },
    { name: 'Al', status: 'accepted' as const },
    { name: 'Cy', status: 'accepted' as const },
    { name: 'Di', status: 'tentative' as const },
  ]

  it('summarizes replies', () => {
    expect(summarizeGuests(guests)).toBe('5 guests · 2 yes, 1 maybe, 1 awaiting, 1 no')
    expect(summarizeGuests([{ name: 'Al', status: 'accepted' }])).toBe('1 guest · 1 yes')
    expect(summarizeGuests([])).toBe('')
  })

  it('sorts yes, maybe, awaiting, no, then by name', () => {
    expect(sortGuests(guests).map((g) => g.name)).toEqual(['Al', 'Cy', 'Di', 'Bo', 'Zoe'])
  })
})

describe('formatReminder', () => {
  const timed = { ...base, start: '2026-12-06T19:00:00.000Z', end: '2026-12-06T20:00:00.000Z' }
  const allDay = { ...base, allDay: true, start: '2026-12-08', end: '2026-12-09' }
  const r = (minutesBefore: number, event = timed) => formatReminder({ minutesBefore }, event, ny).replace(/ | /g, ' ')

  it('describes reminders for timed events relative to the start', () => {
    expect(r(15)).toBe('15 minutes before')
    expect(r(1)).toBe('1 minute before')
    expect(r(60)).toBe('1 hour before')
    expect(r(90)).toBe('1 hour 30 minutes before')
    expect(r(1440)).toBe('1 day before')
    expect(r(2 * 10080)).toBe('2 weeks before')
    expect(r(0)).toBe('At the start')
    expect(r(-10)).toBe('10 minutes after the start')
  })

  it('describes all-day reminders as a time on a day', () => {
    expect(r(15 * 60, allDay)).toBe('9:00 AM the day before')
    expect(r(-9 * 60, allDay)).toBe('9:00 AM on the day')
    expect(r(2 * 1440 + 15 * 60, allDay)).toBe('9:00 AM, 3 days before')
  })

  it('formats a fixed-time reminder in the viewer\'s time zone', () => {
    expect(formatReminder({ at: '2026-12-06T14:30:00.000Z' }, timed, ny).replace(/ | /g, ' ')).toBe('Sun, Dec 6, 9:30 AM')
  })
})
