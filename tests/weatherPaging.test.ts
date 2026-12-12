import { describe, expect, it } from 'vitest'
import {
  dayLabel,
  dayPageCount,
  dayRangeLabel,
  forecastUrl,
  hourlyPageForDay,
  isLessCertain,
  FORECAST_DAYS,
  PAGE_DAYS,
} from '@/lib/weather'

describe('weather paging', () => {
  it('requests 15 days and a week of hours', () => {
    const f = new URL(forecastUrl(51.5, -0.13, 'celsius')).searchParams
    expect(f.get('forecast_days')).toBe('15')
    expect(f.get('forecast_hours')).toBe('168')
  })

  it('fills five full pages of three days', () => {
    expect(FORECAST_DAYS % PAGE_DAYS).toBe(0)
    expect(dayPageCount(15)).toBe(5)
    expect(dayPageCount(16)).toBe(6)
    expect(dayPageCount(0)).toBe(1)
  })

  it('marks days from the eighth on as less certain', () => {
    expect(isLessCertain(0)).toBe(false)
    expect(isLessCertain(6)).toBe(false)
    expect(isLessCertain(7)).toBe(true)
    expect(isLessCertain(14)).toBe(true)
  })

  it('labels today, then weekday and date', () => {
    expect(dayLabel('2026-12-12', 0, 'en-US')).toBe('Today')
    expect(dayLabel('2026-12-16', 4, 'en-US')).toBe('Wed 16')
  })

  it('labels the page range', () => {
    expect(dayRangeLabel(['2026-12-12', '2026-12-13', '2026-12-14'], 0, 'en-US')).toBe('Next 3 days')
    expect(dayRangeLabel(['2026-12-15', '2026-12-16', '2026-12-17'], 1, 'en-US')).toBe('Dec 15 – 17')
    expect(dayRangeLabel(['2026-12-30', '2026-12-31', '2027-01-01'], 2, 'en-US')).toBe('Dec 30 – Jan 1')
    expect(dayRangeLabel(['2026-12-24'], 4, 'en-US')).toBe('Dec 24')
  })

  it('finds the hourly page for a day', () => {
    // Starts at 8 PM on Dec 12: 168 hours, through 7 PM on Dec 19.
    const start = Date.UTC(2026, 11, 12, 20)
    const hours = Array.from({ length: 168 }, (_, i) => ({ time: new Date(start + i * 3600_000).toISOString().slice(0, 16) }))
    expect(hourlyPageForDay(hours, '2026-12-12')).toBe(0) // noon has passed: the first hour
    expect(hourlyPageForDay(hours, '2026-12-13')).toBe(0) // noon is hour 16
    expect(hourlyPageForDay(hours, '2026-12-14')).toBe(1) // noon is hour 40
    expect(hourlyPageForDay(hours, '2026-12-19')).toBe(6) // noon is hour 160
    expect(hourlyPageForDay(hours, '2026-12-20')).toBe(-1)
  })
})
