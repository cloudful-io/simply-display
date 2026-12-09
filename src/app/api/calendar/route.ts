import { NextResponse, type NextRequest } from 'next/server'
import { calendarUrls } from '@/lib/config'
import { currentFamilyMembers } from '@/lib/householdConfig'
import { buildCalendarView, fetchFeeds, isAllowedCalendarUrl, MAX_DAY_OFFSET, type CalendarView } from '@/lib/calendar'
import { isValidTimeZone } from '@/lib/dates'
import { getDb } from '@/lib/db/client'
import { GoogleAccessError } from '@/lib/googleCalendar'
import { currentHouseholdId, currentViewer } from '@/lib/household'
import { householdCalendarView } from '@/lib/householdCalendar'
import { appMode } from '@/lib/mode'

export const dynamic = 'force-dynamic'

const PAGE_DAYS = 3
const COULD_NOT_LOAD = { error: 'Could not load calendar.' }

export async function GET(request: NextRequest) {
  const tz = request.nextUrl.searchParams.get('tz') ?? 'UTC'
  if (!isValidTimeZone(tz)) return NextResponse.json({ error: 'Invalid time zone' }, { status: 400 })
  const offsetParam = request.nextUrl.searchParams.get('offset') ?? '0'
  const offset = /^\d{1,3}$/.test(offsetParam) ? Number(offsetParam) : NaN
  if (!(offset >= 0 && offset <= MAX_DAY_OFFSET)) {
    return NextResponse.json({ error: `offset must be a whole number from 0 to ${MAX_DAY_OFFSET}` }, { status: 400 })
  }
  return appMode() === 'household' ? householdCalendar(tz, offset) : singleHouseholdCalendar(tz, offset)
}

/** Show whatever loaded; only fail when no calendar did. */
function respond(view: CalendarView) {
  if (view.calendars.length > 0 && !view.calendars.some((c) => c.ok)) return NextResponse.json(COULD_NOT_LOAD, { status: 502 })
  return NextResponse.json(view)
}

/** The household's picked Google calendars, through the owner's Google grant. */
async function householdCalendar(tz: string, offset: number) {
  const householdId = await currentHouseholdId()
  if (!householdId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const family = await currentFamilyMembers()
    return respond(await householdCalendarView(await getDb(), householdId, { now: new Date(), timeZone: tz, dayCount: PAGE_DAYS, offset, family }))
  } catch (error) {
    if (error instanceof GoogleAccessError) {
      console.warn('calendar: Google access stopped working:', error.message)
      // Only the owner can fix it, so only the owner is told how; a tablet keeps its last good calendar.
      const body =
        (await currentViewer()) === 'owner'
          ? { error: 'Google access has stopped working.', reconnect: true }
          : COULD_NOT_LOAD
      return NextResponse.json(body, { status: 502 })
    }
    console.error('calendar:', error)
    return NextResponse.json(COULD_NOT_LOAD, { status: 502 })
  }
}

/** Today's app: the secret iCal addresses in GOOGLE_CALENDAR_ICS_URLS. */
async function singleHouseholdCalendar(tz: string, offset: number) {
  const urls = calendarUrls().map((u) => u.replace(/^webcal:\/\//i, 'https://'))
  if (urls.length === 0 || !urls.every(isAllowedCalendarUrl)) {
    return NextResponse.json({ error: 'GOOGLE_CALENDAR_ICS_URLS is missing or invalid.' }, { status: 500 })
  }
  try {
    const [feeds, members] = await Promise.all([fetchFeeds(urls), currentFamilyMembers()])
    return respond(buildCalendarView(feeds, new Date(), tz, PAGE_DAYS, offset, members))
  } catch (error) {
    console.error('calendar:', error)
    return NextResponse.json(COULD_NOT_LOAD, { status: 502 })
  }
}
