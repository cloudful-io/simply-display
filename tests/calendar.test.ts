import { describe, expect, it } from 'vitest'
import { buildViewFromEvents, queryWindow, toPlainText, type CalendarEvent, type LoadedCalendar } from '@/lib/calendar'

// Saturday 5 Dec 2026, 09:00 in New York.
const now = new Date('2026-12-05T14:00:00Z')
const tz = 'America/New_York'

const event = (title: string, start: string, end: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  title,
  location: '',
  calendar: 'Family',
  calendarIndex: 0,
  allDay: start.length === 10,
  start,
  end,
  description: '',
  organizer: '',
  attendees: [],
  conference: '',
  recurring: false,
  reminders: [],
  members: [],
  ...extra,
})

const family = (events: CalendarEvent[]): LoadedCalendar[] => [{ name: 'Family', events }]
const titles = (view: ReturnType<typeof buildViewFromEvents>) => view.days.map((d) => d.events.map((e) => e.title))

describe('buildViewFromEvents', () => {
  it('returns today, tomorrow and the day after', () => {
    const view = buildViewFromEvents(family([]), now, tz)
    expect(view.days.map((d) => d.date)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07'])
    expect(view.days.every((d) => d.events.length === 0)).toBe(true)
  })

  it('starts later when given a day offset', () => {
    const dinner = event('New year dinner', '2027-01-04T00:00:00.000Z', '2027-01-04T01:00:00.000Z')
    const view = buildViewFromEvents(family([dinner]), now, tz, 3, 28)
    expect(view.days.map((d) => d.date)).toEqual(['2027-01-02', '2027-01-03', '2027-01-04'])
    expect(titles(view)).toEqual([[], ['New year dinner'], []])
  })

  it('places timed events by local day and excludes days outside the window', () => {
    const view = buildViewFromEvents(
      family([
        event('Dinner', '2026-12-06T00:00:00.000Z', '2026-12-06T01:00:00.000Z'),
        // 23:30 New York on the 7th is already the 8th in UTC.
        event('Late call', '2026-12-08T04:30:00.000Z', '2026-12-08T04:45:00.000Z'),
        event('Too far', '2026-12-08T14:00:00.000Z', '2026-12-08T15:00:00.000Z'),
        event('Yesterday', '2026-12-04T14:00:00.000Z', '2026-12-04T15:00:00.000Z'),
      ]),
      now,
      tz,
    )
    expect(titles(view)).toEqual([['Dinner'], [], ['Late call']])
  })

  it('does not count a day an event ends on at midnight', () => {
    const view = buildViewFromEvents(family([event('Evening', '2026-12-06T03:00:00.000Z', '2026-12-06T05:00:00.000Z')]), now, tz)
    expect(titles(view)).toEqual([['Evening'], [], []])
  })

  it('handles all-day and multi-day events', () => {
    const view = buildViewFromEvents(
      family([event('Birthday', '2026-12-06', '2026-12-07'), event('Trip', '2026-12-04', '2026-12-07')]),
      now,
      tz,
    )
    expect(titles(view)).toEqual([['Trip'], ['Trip', 'Birthday'], []])
  })

  it('merges calendars and sorts all-day first, then by time', () => {
    const view = buildViewFromEvents(
      [
        { name: 'Work', events: [event('Later', '2026-12-05T20:00:00.000Z', '2026-12-05T21:00:00.000Z', { calendar: 'Work' })] },
        {
          name: 'Home',
          events: [
            event('Earlier', '2026-12-05T15:00:00.000Z', '2026-12-05T16:00:00.000Z', { calendar: 'Home', calendarIndex: 1 }),
            event('Holiday', '2026-12-05', '2026-12-06', { calendar: 'Home', calendarIndex: 1 }),
          ],
        },
      ],
      now,
      tz,
    )
    expect(view.days[0].events.map((e) => [e.title, e.calendar, e.calendarIndex])).toEqual([
      ['Holiday', 'Home', 1],
      ['Earlier', 'Home', 1],
      ['Later', 'Work', 0],
    ])
    expect(view.calendars).toEqual([
      { index: 0, name: 'Work', ok: true },
      { index: 1, name: 'Home', ok: true },
    ])
  })

  it('keeps the other calendars when one did not load, without shifting indexes', () => {
    const dentist = event('Dentist', '2026-12-05T15:00:00.000Z', '2026-12-05T16:00:00.000Z', { calendar: 'Home', calendarIndex: 1 })
    const view = buildViewFromEvents([{ name: 'Work', events: null }, { name: 'Home', events: [dentist] }], now, tz)
    expect(view.calendars).toEqual([
      { index: 0, name: 'Work', ok: false },
      { index: 1, name: 'Home', ok: true },
    ])
    expect(view.days[0].events.map((e) => [e.title, e.calendarIndex])).toEqual([['Dentist', 1]])
  })
})

describe('queryWindow', () => {
  it('asks for two extra days on each side of the days shown', () => {
    const { after, before } = queryWindow(now, 1, 3)
    expect(after.toISOString()).toBe('2026-12-04T14:00:00.000Z')
    expect(before.toISOString()).toBe('2026-12-11T14:00:00.000Z')
  })
})

describe('toPlainText', () => {
  it('flattens Google’s HTML notes to text', () => {
    expect(toPlainText('<p>Hi</p><ul><li>One</li><li>Two</li></ul>')).toBe('Hi\n\n• One\n• Two')
    expect(toPlainText('<b>Bold</b> &lt;tag&gt; &#39;q&#39; &#x2713; &nbsp;x')).toBe("Bold <tag> 'q' ✓  x")
    expect(toPlainText('<a href="https://a.com">https://a.com</a>')).toBe('https://a.com')
  })

  it('keeps plain text, tidies blank lines and caps length', () => {
    expect(toPlainText('Line 1\r\n\r\n\r\n\r\nLine 2   ')).toBe('Line 1\n\nLine 2')
    const long = toPlainText('x'.repeat(5000))
    expect(long.length).toBe(4001)
    expect(long.endsWith('…')).toBe(true)
  })
})
