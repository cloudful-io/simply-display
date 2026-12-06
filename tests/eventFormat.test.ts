import { describe, expect, it } from 'vitest'
import type { CalendarEvent } from '@/lib/calendar'
import { formatEventWhen, sortGuests, summarizeGuests } from '@/lib/eventFormat'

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
