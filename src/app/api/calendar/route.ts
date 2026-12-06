import { NextResponse, type NextRequest } from 'next/server'
import { calendarUrls } from '@/lib/config'
import { buildAgenda, fetchFeeds, isAllowedCalendarUrl, MAX_DAY_OFFSET } from '@/lib/calendar'
import { isValidTimeZone } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const tz = request.nextUrl.searchParams.get('tz') ?? 'UTC'
  if (!isValidTimeZone(tz)) return NextResponse.json({ error: 'Invalid time zone' }, { status: 400 })
  const offsetParam = request.nextUrl.searchParams.get('offset') ?? '0'
  const offset = /^\d{1,3}$/.test(offsetParam) ? Number(offsetParam) : NaN
  if (!(offset >= 0 && offset <= MAX_DAY_OFFSET)) {
    return NextResponse.json({ error: `offset must be a whole number from 0 to ${MAX_DAY_OFFSET}` }, { status: 400 })
  }

  const urls = calendarUrls().map((u) => u.replace(/^webcal:\/\//i, 'https://'))
  if (urls.length === 0 || !urls.every(isAllowedCalendarUrl)) {
    return NextResponse.json({ error: 'GOOGLE_CALENDAR_ICS_URLS is missing or invalid.' }, { status: 500 })
  }
  try {
    const days = buildAgenda(await fetchFeeds(urls), new Date(), tz, 3, offset)
    return NextResponse.json({ days })
  } catch (error) {
    console.error('calendar:', error)
    return NextResponse.json({ error: 'Could not load calendar.' }, { status: 502 })
  }
}
