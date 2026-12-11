import { NextResponse, type NextRequest } from 'next/server'
import { currentFamilyMembers } from '@/lib/householdConfig'
import { MAX_DAY_OFFSET, type CalendarView } from '@/lib/calendar'
import { isValidTimeZone } from '@/lib/dates'
import { getDb } from '@/lib/db/client'
import { GoogleAccessError } from '@/lib/googleCalendar'
import { currentHouseholdId, currentViewer } from '@/lib/household'
import { householdCalendarView } from '@/lib/householdCalendar'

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
  return householdCalendar(tz, offset)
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
