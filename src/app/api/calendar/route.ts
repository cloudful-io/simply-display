import { NextResponse, type NextRequest } from 'next/server'
import { calendarUrls } from '@/lib/config'
import { buildAgenda, fetchFeeds, isAllowedCalendarUrl } from '@/lib/calendar'
import { isValidTimeZone } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const tz = request.nextUrl.searchParams.get('tz') ?? 'UTC'
  if (!isValidTimeZone(tz)) return NextResponse.json({ error: 'Invalid time zone' }, { status: 400 })

  const urls = calendarUrls().map((u) => u.replace(/^webcal:\/\//i, 'https://'))
  if (urls.length === 0 || !urls.every(isAllowedCalendarUrl)) {
    return NextResponse.json({ error: 'GOOGLE_CALENDAR_ICS_URLS is missing or invalid.' }, { status: 500 })
  }
  try {
    const days = buildAgenda(await fetchFeeds(urls), new Date(), tz, 3)
    return NextResponse.json({ days })
  } catch (error) {
    console.error('calendar:', error)
    return NextResponse.json({ error: 'Could not load calendar.' }, { status: 502 })
  }
}
