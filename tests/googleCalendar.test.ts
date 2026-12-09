import { randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET as calendarGet } from '@/app/api/calendar/route'
import { buildCalendarView, buildViewFromEvents, type CalendarEvent } from '@/lib/calendar'
import { chosenCalendarIds, MAX_CALENDARS } from '@/lib/calendarChoice'
import { loadCalendarSettings, saveCalendarChoice } from '@/lib/calendarSettings'
import { decryptSecret, encryptionKey, encryptSecret } from '@/lib/crypto'
import { createHouseholdWithOwner } from '@/lib/db/entry'
import { addCalendar, listCalendars, replaceGoogleCalendars, saveGoogleGrant, updateHouseholdSettings } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { parseFamilyMembers } from '@/lib/family'
import {
  CALENDAR_SCOPES,
  cachedEvents,
  fetchEvents,
  GoogleAccessError,
  mapGoogleEvent,
  refreshAccessToken,
  TtlCache,
  type GoogleEvent,
} from '@/lib/googleCalendar'
import { householdCalendarView } from '@/lib/householdCalendar'
import { freshDb } from './helpers/pglite'

const KEY = randomBytes(32).toString('base64')
const ENV = { ENCRYPTION_KEY: KEY, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' } as unknown as NodeJS.ProcessEnv

describe('encrypting refresh tokens', () => {
  it('round-trips, and stores neither the token nor the same bytes twice', () => {
    const a = encryptSecret('1//refresh-token', ENV)
    const b = encryptSecret('1//refresh-token', ENV)
    expect(decryptSecret(a, ENV)).toBe('1//refresh-token')
    expect(a.equals(b)).toBe(false)
    expect(a.toString('utf8')).not.toContain('refresh-token')
  })

  it('refuses a changed value or another key', () => {
    const stored = encryptSecret('token', ENV)
    const changed = Buffer.from(stored)
    changed[changed.length - 1] ^= 1
    expect(() => decryptSecret(changed, ENV)).toThrow()
    const otherKey = { ENCRYPTION_KEY: randomBytes(32).toString('base64') } as unknown as NodeJS.ProcessEnv
    expect(() => decryptSecret(stored, otherKey)).toThrow()
  })

  it('needs a 32-byte base64 key', () => {
    const env = (value: string | undefined) => ({ ENCRYPTION_KEY: value }) as unknown as NodeJS.ProcessEnv
    expect(encryptionKey(env(undefined))).toBeNull()
    expect(encryptionKey(env(randomBytes(16).toString('base64')))).toBeNull()
    expect(encryptionKey(env('not base64!'))).toBeNull()
    expect(encryptionKey(env(KEY))?.length).toBe(32)
    expect(() => encryptSecret('x', env(undefined))).toThrow(/ENCRYPTION_KEY/)
  })
})

const family = parseFamilyMembers('Mia,Leo')
const ctx = { calendar: 'Family', calendarIndex: 0, family, defaultReminders: [{ method: 'popup', minutes: 10 }] }

describe('mapping Google events', () => {
  const timed: GoogleEvent = {
    summary: ' Soccer ',
    location: 'Field 3',
    description: 'Bring <b>water</b><br>@Mia',
    start: { dateTime: '2026-12-05T10:00:00-05:00' },
    end: { dateTime: '2026-12-05T11:00:00-05:00' },
    organizer: { displayName: 'Will', email: 'will@example.com' },
    attendees: [
      { displayName: 'Ana', email: 'ana@example.com', responseStatus: 'accepted' },
      { email: 'bo@example.com', responseStatus: 'tentative' },
      { email: 'cy@example.com', responseStatus: 'declined' },
      { email: 'di@example.com', responseStatus: 'needsAction' },
    ],
    hangoutLink: 'https://meet.google.com/abc-defg-hij',
    recurringEventId: 'series1',
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 30 },
        { method: 'email', minutes: 1440 },
        { method: 'email', minutes: 30 },
      ],
    },
  }

  it('maps times, notes, member tags, guests, video link and repeats', () => {
    expect(mapGoogleEvent(timed, ctx)).toEqual({
      title: 'Soccer',
      location: 'Field 3',
      calendar: 'Family',
      calendarIndex: 0,
      allDay: false,
      start: '2026-12-05T15:00:00.000Z',
      end: '2026-12-05T16:00:00.000Z',
      description: 'Bring water',
      members: [0],
      organizer: 'Will',
      attendees: [
        { name: 'Ana', status: 'accepted' },
        { name: 'bo@example.com', status: 'tentative' },
        { name: 'cy@example.com', status: 'declined' },
        { name: 'di@example.com', status: 'needs-action' },
      ],
      conference: 'https://meet.google.com/abc-defg-hij',
      recurring: true,
      // Notifications set in Google: an email and a pop-up at the same time count once; earliest first.
      reminders: [{ minutesBefore: 1440 }, { minutesBefore: 30 }],
    } satisfies CalendarEvent)
  })

  it("uses the calendar's default notifications when the event does", () => {
    const event = mapGoogleEvent({ ...timed, reminders: { useDefault: true } }, ctx)
    expect(event?.reminders).toEqual([{ minutesBefore: 10 }])
    expect(mapGoogleEvent({ ...timed, reminders: { useDefault: false } }, ctx)?.reminders).toEqual([])
  })

  it('maps all-day events with an exclusive end, without the timed defaults', () => {
    const event = mapGoogleEvent({ summary: 'Trip', start: { date: '2026-12-05' }, end: { date: '2026-12-08' }, reminders: { useDefault: true } }, ctx)
    expect(event).toMatchObject({ allDay: true, start: '2026-12-05', end: '2026-12-08', reminders: [], recurring: false })
    expect(mapGoogleEvent({ start: { date: '2026-12-05' } }, ctx)).toMatchObject({ title: '(No title)', end: '2026-12-06' })
  })

  it('takes a video link from conference data, https only', () => {
    const conferenceData = { entryPoints: [{ entryPointType: 'phone', uri: 'tel:+1' }, { entryPointType: 'video', uri: 'https://zoom.us/j/1' }] }
    expect(mapGoogleEvent({ ...timed, hangoutLink: undefined, conferenceData }, ctx)?.conference).toBe('https://zoom.us/j/1')
    expect(mapGoogleEvent({ ...timed, hangoutLink: 'http://insecure.example' }, ctx)?.conference).toBe('')
  })

  it('skips cancelled occurrences, working-location entries and unreadable times', () => {
    expect(mapGoogleEvent({ ...timed, status: 'cancelled' }, ctx)).toBeNull()
    expect(mapGoogleEvent({ ...timed, eventType: 'workingLocation' }, ctx)).toBeNull()
    expect(mapGoogleEvent({ ...timed, start: { dateTime: 'soon' } }, ctx)).toBeNull()
    expect(mapGoogleEvent({ ...timed, end: { dateTime: '2026-12-05T09:00:00-05:00' } }, ctx)?.end).toBe('2026-12-05T15:00:00.000Z')
  })

  it('gives the same event as the iCal feed does', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//EN
X-WR-CALNAME:Family
BEGIN:VEVENT
UID:1
DTSTAMP:20261201T000000Z
DTSTART:20261205T150000Z
DTEND:20261205T160000Z
SUMMARY:Soccer
LOCATION:Field 3
DESCRIPTION:Bring water\\n@Mia
ORGANIZER;CN=Will:mailto:will@example.com
ATTENDEE;CN=Ana;PARTSTAT=ACCEPTED:mailto:ana@example.com
ATTENDEE;PARTSTAT=TENTATIVE:mailto:bo@example.com
X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT30M
END:VALARM
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P1D
END:VALARM
END:VEVENT
END:VCALENDAR`
    const now = new Date('2026-12-05T14:00:00Z')
    const fromIcs = buildCalendarView([ics], now, 'America/New_York', 3, 0, family)
    const google = mapGoogleEvent(
      {
        ...timed,
        description: 'Bring water<br>@Mia',
        recurringEventId: undefined,
        attendees: timed.attendees!.slice(0, 2),
      },
      ctx,
    )!
    const fromApi = buildViewFromEvents([{ name: 'Family', events: [google] }], now, 'America/New_York', 3, 0)
    expect(fromApi).toEqual(fromIcs)
  })
})

// ---------- A fake Google ----------

interface FakeGoogle {
  fetch: typeof fetch
  calls: string[]
  /** Calendar id → events, or an HTTP status to fail with. */
  events: Record<string, GoogleEvent[] | number>
  calendars: { id: string; summary: string; primary?: boolean }[]
  /** What the token endpoint does. */
  token: 'ok' | 'invalid_grant' | 'down'
  /** Access tokens the API accepts (others get 401). */
  accepted: Set<string>
}

function fakeGoogle(): FakeGoogle {
  let issued = 0
  const fake: FakeGoogle = {
    calls: [],
    events: {},
    calendars: [],
    token: 'ok',
    accepted: new Set(),
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input))
      fake.calls.push(url.pathname)
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
      if (url.host === 'oauth2.googleapis.com') {
        const body = new URLSearchParams(String(init?.body))
        expect(body.get('refresh_token')).toBe('1//refresh')
        if (fake.token === 'invalid_grant') return json({ error: 'invalid_grant' }, 400)
        if (fake.token === 'down') return json({}, 503)
        const token = `access-${++issued}`
        fake.accepted.add(token)
        return json({ access_token: token, expires_in: 3599 })
      }
      const auth = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? ''
      if (!fake.accepted.has(auth)) return json({ error: { code: 401 } }, 401)
      if (url.pathname.endsWith('/users/me/calendarList')) return json({ items: fake.calendars })
      const match = url.pathname.match(/\/calendars\/([^/]+)\/events$/)
      const events = match ? fake.events[decodeURIComponent(match[1])] : undefined
      if (events === undefined) return json({ error: { code: 404 } }, 404)
      if (typeof events === 'number') return json({ error: { code: events } }, events)
      expect(url.searchParams.get('singleEvents')).toBe('true')
      return json({ items: events, defaultReminders: [{ method: 'popup', minutes: 10 }] })
    }) as typeof fetch,
  }
  return fake
}

describe('the Google Calendar API client', () => {
  it('reads every page of events', async () => {
    const pages: Record<string, unknown> = {
      '': { items: [{ summary: 'A' }], nextPageToken: 'p2', defaultReminders: [{ minutes: 5 }] },
      p2: { items: [{ summary: 'B' }] },
    }
    const f = (async (input: string) => {
      const token = new URL(input).searchParams.get('pageToken') ?? ''
      return new Response(JSON.stringify(pages[token]))
    }) as unknown as typeof fetch
    const page = await fetchEvents('t', 'family@group.calendar.google.com', new Date(0), new Date(1), f)
    expect(page.items.map((e) => e.summary)).toEqual(['A', 'B'])
    expect(page.defaultReminders).toEqual([{ minutes: 5 }])
  })

  it('treats a refused grant as needing to reconnect, and other failures as passing', async () => {
    const fake = fakeGoogle()
    fake.token = 'invalid_grant'
    const client = { clientId: 'c', clientSecret: 's' }
    await expect(refreshAccessToken('1//refresh', client, 0, fake.fetch)).rejects.toBeInstanceOf(GoogleAccessError)
    fake.token = 'down'
    const down = refreshAccessToken('1//refresh', client, 0, fake.fetch)
    await expect(down).rejects.toThrow()
    await expect(down).rejects.not.toBeInstanceOf(GoogleAccessError)
  })

  it('treats a missing calendar scope as needing to reconnect', async () => {
    const f = (async () =>
      new Response(JSON.stringify({ error: { errors: [{ reason: 'insufficientPermissions' }], message: 'Insufficient Permission' } }), {
        status: 403,
      })) as unknown as typeof fetch
    await expect(fetchEvents('t', 'x', new Date(0), new Date(1), f)).rejects.toBeInstanceOf(GoogleAccessError)
  })

  it('caches results for a while, shares requests in flight, and can forget failures', async () => {
    const cache = new TtlCache<number>(60_000)
    let loads = 0
    const load = () => Promise.resolve(++loads)
    expect(await Promise.all([cache.get('k', load, 0), cache.get('k', load, 1)])).toEqual([1, 1])
    expect(await cache.get('k', load, 59_999)).toBe(1)
    expect(await cache.get('k', load, 60_000)).toBe(2)

    const forgetful = new TtlCache<number>(60_000, { keepFailures: false })
    await expect(forgetful.get('k', () => Promise.reject(new Error('down')), 0)).rejects.toThrow()
    expect(await forgetful.get('k', () => Promise.resolve(7), 1)).toBe(7)

    const small = new TtlCache<number>(60_000, { maxEntries: 2 })
    for (const k of ['a', 'b', 'c']) await small.get(k, () => Promise.resolve(1), 0)
    let reloaded = false
    await small.get('a', () => ((reloaded = true), Promise.resolve(1)), 0)
    expect(reloaded).toBe(true)
  })
})

// ---------- A household's calendars ----------

let db: Db
let close: () => Promise<void>
let households = 0
let signedIn: HouseholdId | null = null
let viewer: 'owner' | 'device' | null = null

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))
vi.mock('@/lib/household', () => ({
  currentHouseholdId: () => Promise.resolve(signedIn),
  currentViewer: () => Promise.resolve(viewer),
}))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const aHousehold = async () =>
  (await createHouseholdWithOwner(db, { name: `G${++households}`, googleSub: `gc-${households}`, email: 'o@example.com' })).householdId

async function connect(householdId: HouseholdId, scopes: readonly string[] = CALENDAR_SCOPES) {
  await saveGoogleGrant(db, householdId, { encryptedRefreshToken: encryptSecret('1//refresh', ENV), scopes: ['openid', ...scopes] })
}

const NOW = new Date('2026-12-05T14:00:00Z')
const view = (householdId: HouseholdId, fake: FakeGoogle, offset = 0) =>
  householdCalendarView(db, householdId, { now: NOW, timeZone: 'America/New_York', dayCount: 3, offset, family, fetchImpl: fake.fetch }, ENV)

const at = (summary: string, iso: string): GoogleEvent => ({
  summary,
  start: { dateTime: iso },
  end: { dateTime: new Date(new Date(iso).getTime() + 3600_000).toISOString() },
  // What Google sends for an event left on the calendar's default notifications.
  reminders: { useDefault: true },
})

describe("a household's calendar view", () => {
  it('says so when no calendars are picked', async () => {
    const h = await aHousehold()
    const result = await view(h, fakeGoogle())
    expect(result.notice).toBe('no-calendars')
    expect(result.calendars).toEqual([])
    expect(result.days).toHaveLength(3)
  })

  it('shows the picked calendars in the chosen order, with their events, from any page', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [
      { googleCalendarId: 'kids@group', displayName: 'Kids' },
      { googleCalendarId: 'me@example.com', displayName: 'Mine' },
    ])
    const fake = fakeGoogle()
    fake.events = {
      'me@example.com': [at('Dentist', '2026-12-05T16:00:00Z'), at('Far ahead', '2027-02-01T16:00:00Z')],
      'kids@group': [at('Soccer', '2026-12-06T15:00:00Z')],
    }
    const result = await view(h, fake)
    expect(result.calendars).toEqual([
      { index: 0, name: 'Kids', ok: true },
      { index: 1, name: 'Mine', ok: true },
    ])
    expect(result.days.map((d) => d.events.map((e) => `${e.title}:${e.calendarIndex}`))).toEqual([['Dentist:1'], ['Soccer:0'], []])
    // Notifications from the calendar's defaults show as reminders.
    expect(result.days[0].events[0].reminders).toEqual([{ minutesBefore: 10 }])
    // A later page comes from the same cached response.
    const calls = fake.calls.length
    const later = await view(h, fake, 57)
    expect(later.days[1].events.map((e) => e.title)).toEqual(['Far ahead'])
    expect(fake.calls.length).toBe(calls)
  })

  it('marks one failing calendar as not loaded and shows the others', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [
      { googleCalendarId: 'gone@group', displayName: 'Gone' },
      { googleCalendarId: 'ok@group', displayName: 'Fine' },
    ])
    const fake = fakeGoogle()
    fake.events = { 'gone@group': 404, 'ok@group': [at('Lunch', '2026-12-05T17:00:00Z')] }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await view(h, fake)
    expect(result.calendars.map((c) => c.ok)).toEqual([false, true])
    expect(result.days[0].events.map((e) => e.title)).toEqual(['Lunch'])
  })

  it('asks Google once a minute per calendar, whatever the number of tablets', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'a@group', displayName: 'A' }])
    const fake = fakeGoogle()
    fake.events = { 'a@group': [] }
    await Promise.all([view(h, fake), view(h, fake), view(h, fake, 3)])
    expect(fake.calls.filter((p) => p.endsWith('/events'))).toHaveLength(1)
    expect(fake.calls.filter((p) => p === '/token')).toHaveLength(1)
  })

  it('gets a new access token when Google refuses the cached one', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'a@group', displayName: 'A' }])
    const fake = fakeGoogle()
    fake.events = { 'a@group': [] }
    const google = { grantKey: `${h}\nretry`, refreshToken: () => '1//refresh', client: { clientId: 'c', clientSecret: 's' } }
    await cachedEvents(google, 'first@group', NOW, fake.fetch).catch(() => {})
    fake.accepted.clear()
    fake.events['b@group'] = [at('B', '2026-12-05T17:00:00Z')]
    const page = await cachedEvents(google, 'b@group', NOW, fake.fetch)
    expect(page.items).toHaveLength(1)
    expect(fake.calls.filter((p) => p === '/token')).toHaveLength(2)
  })

  it('throws GoogleAccessError when the grant is revoked, missing or lacks calendar access', async () => {
    const h = await aHousehold()
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'a@group', displayName: 'A' }])
    const fake = fakeGoogle()
    fake.events = { 'a@group': [] }
    await expect(view(h, fake)).rejects.toBeInstanceOf(GoogleAccessError)
    await connect(h, [CALENDAR_SCOPES[0]])
    await expect(view(h, fake)).rejects.toBeInstanceOf(GoogleAccessError)
    await connect(h)
    fake.token = 'invalid_grant'
    await expect(view(h, fake)).rejects.toBeInstanceOf(GoogleAccessError)
  })

  it('starts again with a new grant when the owner reconnects', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'a@group', displayName: 'A' }])
    const fake = fakeGoogle()
    fake.events = { 'a@group': [] }
    fake.token = 'invalid_grant'
    await expect(view(h, fake)).rejects.toBeInstanceOf(GoogleAccessError)
    fake.token = 'ok'
    // Saved a moment later, so the grant's time (and the cache key) differs.
    await new Promise((r) => setTimeout(r, 5))
    await connect(h)
    expect((await view(h, fake)).calendars[0].ok).toBe(true)
  })

  it('ignores iCal rows, which households cannot add yet', async () => {
    const h = await aHousehold()
    await addCalendar(db, h, { source: 'ical', encryptedIcalUrl: encryptSecret('https://x', ENV), displayName: 'Old', position: 0 })
    expect((await view(h, fakeGoogle())).notice).toBe('no-calendars')
  })
})

describe('the calendar route in household mode', () => {
  const get = (offset = 0) => calendarGet(new NextRequest(`https://display.test/api/calendar?tz=America/New_York&offset=${offset}`))

  function householdMode(fake: FakeGoogle) {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v as string)
    vi.stubGlobal('fetch', fake.fetch)
  }

  it('returns the view with member tags from the household settings', async () => {
    const h = await aHousehold()
    await connect(h)
    await updateHouseholdSettings(db, h, { members: [{ name: 'Mia', nicknames: [] }] })
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'r@group', displayName: 'Route' }])
    const fake = fakeGoogle()
    fake.events = { 'r@group': [{ ...at('Swim', new Date().toISOString()), description: '@Mia' }] }
    householdMode(fake)
    signedIn = h
    viewer = 'device'
    const res = await get()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.calendars).toEqual([{ index: 0, name: 'Route', ok: true }])
    const events = body.days.flatMap((d: { events: CalendarEvent[] }) => d.events)
    expect(events[0]).toMatchObject({ title: 'Swim', members: [0] })
  })

  it('tells only the owner to reconnect Google; a tablet just keeps what it has', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'x@group', displayName: 'X' }])
    const fake = fakeGoogle()
    fake.token = 'invalid_grant'
    householdMode(fake)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    signedIn = h
    viewer = 'device'
    const tablet = await get()
    expect(tablet.status).toBe(502)
    expect(await tablet.json()).toEqual({ error: 'Could not load calendar.' })
    viewer = 'owner'
    const owner = await get()
    expect(owner.status).toBe(502)
    expect(await owner.json()).toMatchObject({ reconnect: true })
  })

  it('fails only when every calendar fails', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'down@group', displayName: 'Down' }])
    const fake = fakeGoogle()
    fake.events = { 'down@group': 500 }
    householdMode(fake)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    signedIn = h
    expect((await get()).status).toBe(502)
  })

  it('reports no calendars picked', async () => {
    householdMode(fakeGoogle())
    signedIn = await aHousehold()
    const res = await get()
    expect(res.status).toBe(200)
    expect((await res.json()).notice).toBe('no-calendars')
  })
})

describe('choosing calendars in settings', () => {
  it('shows what is needed to connect', async () => {
    const h = await aHousehold()
    const fake = fakeGoogle()
    expect(await loadCalendarSettings(db, h, { ...ENV, ENCRYPTION_KEY: '' }, fake.fetch)).toEqual({ status: 'misconfigured' })
    expect(await loadCalendarSettings(db, h, ENV, fake.fetch)).toEqual({ status: 'not-connected' })
    await replaceGoogleCalendars(db, h, [{ googleCalendarId: 'a@group', displayName: 'A' }])
    expect(await loadCalendarSettings(db, h, ENV, fake.fetch)).toEqual({ status: 'reconnect', chosen: ['A'] })
    await connect(h)
    fake.token = 'invalid_grant'
    expect(await loadCalendarSettings(db, h, ENV, fake.fetch)).toEqual({ status: 'reconnect', chosen: ['A'] })
  })

  it("lists the owner's calendars with the chosen ones first, and notes ones that are gone", async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceGoogleCalendars(db, h, [
      { googleCalendarId: 'kids@group', displayName: 'Kids' },
      { googleCalendarId: 'old@group', displayName: 'Old' },
    ])
    const fake = fakeGoogle()
    fake.calendars = [
      { id: 'work@group', summary: 'Work' },
      { id: 'me@example.com', summary: 'Me', primary: true },
      { id: 'kids@group', summary: 'Kids' },
    ]
    const settings = await loadCalendarSettings(db, h, ENV, fake.fetch)
    expect(settings).toEqual({
      status: 'connected',
      choices: [
        { id: 'kids@group', name: 'Kids', primary: false },
        { id: 'me@example.com', name: 'Me', primary: true },
        { id: 'work@group', name: 'Work', primary: false },
      ],
      chosen: ['kids@group'],
      missing: ['Old'],
    })
  })

  it("saves the choice in order, with Google's names, and refuses anything else", async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakeGoogle()
    fake.calendars = [
      { id: 'me@example.com', summary: 'Me', primary: true },
      { id: 'kids@group', summary: 'Kids' },
    ]
    const form = new FormData()
    for (const id of ['kids@group', 'me@example.com', 'kids@group', '']) form.append('calendar', id)
    const ids = chosenCalendarIds(form)
    expect(ids).toEqual(['kids@group', 'me@example.com'])
    expect(await saveCalendarChoice(db, h, ids, ENV, fake.fetch)).toEqual({ ok: true, count: 2 })
    expect((await listCalendars(db, h)).map((c) => [c.googleCalendarId, c.displayName, c.position])).toEqual([
      ['kids@group', 'Kids', 0],
      ['me@example.com', 'Me', 1],
    ])

    expect(await saveCalendarChoice(db, h, ['someone-else@group'], ENV, fake.fetch)).toMatchObject({ ok: false })
    const tooMany = Array.from({ length: MAX_CALENDARS + 1 }, (_, i) => `c${i}`)
    expect(await saveCalendarChoice(db, h, tooMany, ENV, fake.fetch)).toMatchObject({ ok: false })
    // Access revoked: Google refuses the cached access token, then the refresh token.
    fake.token = 'invalid_grant'
    fake.accepted.clear()
    expect(await saveCalendarChoice(db, h, [], ENV, fake.fetch)).toMatchObject({ ok: false, reconnect: true })
    // Nothing changed by the refused saves.
    expect(await listCalendars(db, h)).toHaveLength(2)

    // Saving none clears the choice.
    fake.token = 'ok'
    await connect(h)
    expect(await saveCalendarChoice(db, h, [], ENV, fake.fetch)).toEqual({ ok: true, count: 0 })
    expect(await listCalendars(db, h)).toEqual([])
  })

  it("keeps one household's calendars apart from another's", async () => {
    const a = await aHousehold()
    const b = await aHousehold()
    await replaceGoogleCalendars(db, a, [{ googleCalendarId: 'shared@group', displayName: 'A' }])
    await replaceGoogleCalendars(db, b, [{ googleCalendarId: 'shared@group', displayName: 'B' }])
    await replaceGoogleCalendars(db, a, [])
    expect(await listCalendars(db, a)).toEqual([])
    expect((await listCalendars(db, b)).map((c) => c.displayName)).toEqual(['B'])
  })
})
