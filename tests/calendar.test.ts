import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseFamilyMembers } from '@/lib/family'
import { buildAgenda, buildCalendarView, fetchFeeds, toPlainText } from '@/lib/calendar'

const ics = (body: string, name = 'Family') => `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//EN
X-WR-CALNAME:${name}
BEGIN:VTIMEZONE
TZID:America/New_York
BEGIN:STANDARD
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
TZOFFSETFROM:-0400
TZOFFSETTO:-0500
TZNAME:EST
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
TZOFFSETFROM:-0500
TZOFFSETTO:-0400
TZNAME:EDT
END:DAYLIGHT
END:VTIMEZONE
${body}
END:VCALENDAR`

const event = (uid: string, lines: string) => `BEGIN:VEVENT
UID:${uid}
DTSTAMP:20261201T000000Z
${lines}
END:VEVENT`

// Saturday 5 Dec 2026, 09:00 in New York.
const now = new Date('2026-12-05T14:00:00Z')
const tz = 'America/New_York'

describe('buildAgenda', () => {
  it('returns today, tomorrow and the day after', () => {
    const days = buildAgenda([ics('')], now, tz)
    expect(days.map((d) => d.date)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07'])
    expect(days.every((d) => d.events.length === 0)).toBe(true)
  })

  it('starts later when given a day offset, expanding repeats that far out', () => {
    const feed = ics(
      [
        event('r', 'DTSTART;TZID=America/New_York:20240101T080000\nDTEND;TZID=America/New_York:20240101T083000\nRRULE:FREQ=DAILY\nSUMMARY:Walk'),
        event('n', 'DTSTART;TZID=America/New_York:20270103T190000\nDTEND;TZID=America/New_York:20270103T200000\nSUMMARY:New year dinner'),
      ].join('\n'),
    )
    const days = buildAgenda([feed], now, tz, 3, 28)
    expect(days.map((d) => d.date)).toEqual(['2027-01-02', '2027-01-03', '2027-01-04'])
    expect(days.map((d) => d.events.map((e) => e.title))).toEqual([['Walk'], ['Walk', 'New year dinner'], ['Walk']])
  })

  it('places timed events by local day and excludes days outside the window', () => {
    const feed = ics(
      [
        event('a', 'DTSTART;TZID=America/New_York:20261205T190000\nDTEND;TZID=America/New_York:20261205T200000\nSUMMARY:Dinner\nLOCATION:Home'),
        // 23:30 New York on the 7th is already the 8th in UTC.
        event('b', 'DTSTART;TZID=America/New_York:20261207T233000\nDTEND;TZID=America/New_York:20261207T234500\nSUMMARY:Late call'),
        event('c', 'DTSTART;TZID=America/New_York:20261208T090000\nDTEND;TZID=America/New_York:20261208T100000\nSUMMARY:Too far'),
        event('d', 'DTSTART;TZID=America/New_York:20261204T090000\nDTEND;TZID=America/New_York:20261204T100000\nSUMMARY:Yesterday'),
      ].join('\n'),
    )
    const days = buildAgenda([feed], now, tz)
    expect(days[0].events.map((e) => e.title)).toEqual(['Dinner'])
    expect(days[0].events[0]).toMatchObject({ location: 'Home', calendar: 'Family', allDay: false, start: '2026-12-06T00:00:00.000Z' })
    expect(days[1].events).toEqual([])
    expect(days[2].events.map((e) => e.title)).toEqual(['Late call'])
  })

  it('handles all-day and multi-day events', () => {
    const feed = ics(
      [
        event('a', 'DTSTART;VALUE=DATE:20261206\nDTEND;VALUE=DATE:20261207\nSUMMARY:Birthday'),
        event('b', 'DTSTART;VALUE=DATE:20261204\nDTEND;VALUE=DATE:20261207\nSUMMARY:Trip'),
      ].join('\n'),
    )
    const days = buildAgenda([feed], now, tz)
    expect(days[0].events.map((e) => e.title)).toEqual(['Trip'])
    expect(days[1].events.map((e) => e.title).sort()).toEqual(['Birthday', 'Trip'])
    expect(days[2].events).toEqual([])
    expect(days[1].events.every((e) => e.allDay)).toBe(true)
  })

  it('expands recurring events, honouring exclusions and overrides', () => {
    const feed = ics(
      [
        event(
          'r',
          'DTSTART;TZID=America/New_York:20240101T080000\nDTEND;TZID=America/New_York:20240101T083000\nRRULE:FREQ=DAILY\nEXDATE;TZID=America/New_York:20261206T080000\nSUMMARY:Walk',
        ),
        event(
          'r',
          'RECURRENCE-ID;TZID=America/New_York:20261207T080000\nDTSTART;TZID=America/New_York:20261207T100000\nDTEND;TZID=America/New_York:20261207T103000\nSUMMARY:Late walk',
        ),
      ].join('\n'),
    )
    const days = buildAgenda([feed], now, tz)
    expect(days[0].events.map((e) => e.title)).toEqual(['Walk'])
    expect(days[1].events).toEqual([])
    expect(days[2].events.map((e) => e.title)).toEqual(['Late walk'])
  })

  it('merges calendars and sorts all-day first, then by time', () => {
    const a = ics(event('a', 'DTSTART:20261205T200000Z\nDTEND:20261205T210000Z\nSUMMARY:Later'), 'Work')
    const b = ics(
      [
        event('b', 'DTSTART:20261205T150000Z\nDTEND:20261205T160000Z\nSUMMARY:Earlier'),
        event('c', 'DTSTART;VALUE=DATE:20261205\nDTEND;VALUE=DATE:20261206\nSUMMARY:Holiday'),
      ].join('\n'),
      'Home',
    )
    const today = buildAgenda([a, b], now, tz)[0].events
    expect(today.map((e) => [e.title, e.calendar, e.calendarIndex])).toEqual([
      ['Holiday', 'Home', 1],
      ['Earlier', 'Home', 1],
      ['Later', 'Work', 0],
    ])
  })
})

describe('reminders', () => {
  const alarm = (lines: string) => `BEGIN:VALARM\n${lines}\nEND:VALARM`

  it('reads relative and fixed reminders, earliest first', () => {
    const feed = ics(
      event(
        'r',
        [
          'DTSTART:20261205T200000Z',
          'DTEND:20261205T210000Z',
          'SUMMARY:Dinner',
          alarm('ACTION:DISPLAY\nTRIGGER:-PT15M\nDESCRIPTION:x'),
          alarm('ACTION:AUDIO\nTRIGGER:-P1D'),
          alarm('ACTION:DISPLAY\nTRIGGER;VALUE=DATE-TIME:20261205T120000Z\nDESCRIPTION:x'),
          alarm('ACTION:DISPLAY\nTRIGGER:-PT15M\nDESCRIPTION:duplicate'),
        ].join('\n'),
      ),
    )
    expect(buildAgenda([feed], now, tz)[0].events[0].reminders).toEqual([
      { minutesBefore: 1440 },
      { at: '2026-12-05T12:00:00.000Z' },
      { minutesBefore: 15 },
    ])
  })

  it('skips "no alert" placeholders and counts RELATED=END from the end', () => {
    const feed = ics(
      event(
        'n',
        [
          'DTSTART:20261205T200000Z',
          'DTEND:20261205T210000Z',
          'SUMMARY:Call',
          alarm('ACTION:NONE\nTRIGGER;VALUE=DATE-TIME:19760401T005545Z'),
          alarm('ACTION:DISPLAY\nTRIGGER;RELATED=END:-PT10M\nDESCRIPTION:x'),
        ].join('\n'),
      ),
    )
    expect(buildAgenda([feed], now, tz)[0].events[0].reminders).toEqual([{ minutesBefore: -50 }])
  })

  it('applies a repeating event\'s reminder to each occurrence, and is empty without alarms', () => {
    const feed = ics(
      [
        event('w', 'DTSTART;TZID=America/New_York:20261205T190000\nDTEND;TZID=America/New_York:20261205T200000\nRRULE:FREQ=DAILY\nSUMMARY:Walk\n' + alarm('ACTION:AUDIO\nTRIGGER:-PT30M')),
        event('p', 'DTSTART;VALUE=DATE:20261206\nDTEND;VALUE=DATE:20261207\nSUMMARY:Plain'),
      ].join('\n'),
    )
    const days = buildAgenda([feed], now, tz)
    expect(days[2].events.find((e) => e.title === 'Walk')?.reminders).toEqual([{ minutesBefore: 30 }])
    expect(days[1].events.find((e) => e.title === 'Plain')?.reminders).toEqual([])
  })
})

describe('family member tags', () => {
  it('tags events from @names in the notes, for every occurrence, and hides the tag lines', () => {
    const feed = ics(
      event(
        't',
        'DTSTART;TZID=America/New_York:20261205T160000\nDTEND;TZID=America/New_York:20261205T170000\nRRULE:FREQ=DAILY\nSUMMARY:Practice\nDESCRIPTION:@Mia @Leo<br>Bring water',
      ),
    )
    const days = buildCalendarView([feed], now, tz, 3, 0, parseFamilyMembers('Mia,Leo')).days
    for (const day of days) expect(day.events[0]).toMatchObject({ members: [0, 1], description: 'Bring water' })
    expect(buildAgenda([feed], now, tz)[0].events[0]).toMatchObject({ members: [], description: '@Mia @Leo\nBring water' })
  })
})

describe('several calendars', () => {
  afterEach(() => vi.restoreAllMocks())

  const work = ics(event('w', 'DTSTART:20261205T200000Z\nDTEND:20261205T210000Z\nSUMMARY:Review'), 'Work')
  const home = ics(event('h', 'DTSTART:20261205T150000Z\nDTEND:20261205T160000Z\nSUMMARY:Dentist'), 'Home')

  it('lists every calendar with its colour index', () => {
    expect(buildCalendarView([work, home], now, tz).calendars).toEqual([
      { index: 0, name: 'Work', ok: true },
      { index: 1, name: 'Home', ok: true },
    ])
  })

  it('keeps the other calendars when one could not be fetched, without shifting indexes', () => {
    const view = buildCalendarView([null, home], now, tz)
    expect(view.calendars).toEqual([
      { index: 0, name: 'Calendar 1', ok: false },
      { index: 1, name: 'Home', ok: true },
    ])
    expect(view.days[0].events.map((e) => [e.title, e.calendarIndex])).toEqual([['Dentist', 1]])
  })

  it('keeps the other calendars when one feed is unreadable', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = buildCalendarView([work, 'not a calendar'], now, tz)
    expect(view.calendars.map((c) => c.ok)).toEqual([true, false])
    expect(view.days[0].events.map((e) => e.title)).toEqual(['Review'])
  })

  it('returns null for a feed that fails to download and keeps the rest', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).includes('bad') ? new Response('gone', { status: 404 }) : new Response('ICS'),
    )
    await expect(fetchFeeds(['https://a.test/good', 'https://a.test/bad'])).resolves.toEqual(['ICS', null])
  })

  it('gives up on a feed that stalls after 10 seconds', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new Error('timed out')))
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) =>
      init?.signal?.aborted ? Promise.reject(init.signal.reason) : new Promise(() => {}),
    )
    await expect(fetchFeeds(['https://a.test/slow', 'https://a.test/also-slow'])).resolves.toEqual([null, null])
    expect(timeout).toHaveBeenCalledWith(10_000)
  })
})

describe('event details', () => {
  it('includes notes, organizer, guests, video link and repeat flag', () => {
    const feed = ics(
      event(
        'meet',
        [
          'DTSTART;TZID=America/New_York:20261205T140000',
          'DTEND;TZID=America/New_York:20261205T150000',
          'RRULE:FREQ=WEEKLY',
          'SUMMARY:Planning',
          'DESCRIPTION:Agenda:<br>1. Budget<br><a href="https://example.com/doc">Plan doc</a> &amp\; more',
          'ORGANIZER;CN=Sam Lee:mailto:sam@example.com',
          'ATTENDEE;PARTSTAT=ACCEPTED;CN=Sam Lee:mailto:sam@example.com',
          'ATTENDEE;PARTSTAT=DECLINED;CN=Alex Kim:mailto:alex@example.com',
          'ATTENDEE;PARTSTAT=TENTATIVE:mailto:jo@example.com',
          'ATTENDEE:mailto:pat@example.com',
          'X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij',
        ].join('\n'),
      ),
    )
    const [planning] = buildAgenda([feed], now, tz)[0].events
    expect(planning).toMatchObject({
      title: 'Planning',
      description: 'Agenda:\n1. Budget\nPlan doc (https://example.com/doc) & more',
      organizer: 'Sam Lee',
      attendees: [
        { name: 'Sam Lee', status: 'accepted' },
        { name: 'Alex Kim', status: 'declined' },
        { name: 'jo@example.com', status: 'tentative' },
        { name: 'pat@example.com', status: 'needs-action' },
      ],
      conference: 'https://meet.google.com/abc-defg-hij',
      recurring: true,
    })
  })

  it('leaves details empty when the feed has none', () => {
    const feed = ics(event('plain', 'DTSTART:20261205T150000Z\nDTEND:20261205T160000Z\nSUMMARY:Plain'))
    expect(buildAgenda([feed], now, tz)[0].events[0]).toMatchObject({
      description: '',
      organizer: '',
      attendees: [],
      conference: '',
      recurring: false,
    })
  })

  it('marks a moved occurrence as part of a series', () => {
    const feed = ics(
      [
        event('r', 'DTSTART;TZID=America/New_York:20261201T080000\nDTEND;TZID=America/New_York:20261201T083000\nRRULE:FREQ=DAILY\nSUMMARY:Walk'),
        event('r', 'RECURRENCE-ID;TZID=America/New_York:20261207T080000\nDTSTART;TZID=America/New_York:20261207T100000\nDTEND;TZID=America/New_York:20261207T103000\nSUMMARY:Late walk'),
      ].join('\n'),
    )
    expect(buildAgenda([feed], now, tz)[2].events[0]).toMatchObject({ title: 'Late walk', recurring: true })
  })

  it('ignores a video link that is not https', () => {
    const feed = ics(event('x', 'DTSTART:20261205T150000Z\nDTEND:20261205T160000Z\nSUMMARY:X\nX-GOOGLE-CONFERENCE:javascript:alert(1)'))
    expect(buildAgenda([feed], now, tz)[0].events[0].conference).toBe('')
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
