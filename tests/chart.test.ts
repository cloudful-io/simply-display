import { describe, expect, it } from 'vitest'
import { extremes, hourLabel, hourTickLabel, niceScale, pageTitle } from '@/lib/chart'
import { compassPoint, forecastUrl, parseForecast } from '@/lib/weather'

describe('niceScale', () => {
  it('rounds bounds outward to clean steps', () => {
    expect(niceScale(41.3, 58.9)).toEqual({ min: 40, max: 60, ticks: [40, 45, 50, 55, 60] })
    expect(niceScale(51.2, 60.7)).toEqual({ min: 50, max: 65, ticks: [50, 55, 60, 65] })
    expect(niceScale(51.2, 55.1).ticks.every(Number.isInteger)).toBe(true)
    expect(niceScale(0, 33).ticks).toEqual([0, 10, 20, 30, 40])
    expect(niceScale(0, 0.03).ticks).toEqual([0, 0.01, 0.02, 0.03])
  })

  it('handles flat and missing data', () => {
    expect(niceScale(5, 5).min).toBeLessThan(5)
    expect(niceScale(5, 5).max).toBeGreaterThan(5)
    expect(niceScale(NaN, 3)).toEqual({ min: 0, max: 1, ticks: [0, 1] })
  })
})

describe('chart helpers', () => {
  it('labels hours in the location’s own time, not the viewer’s', () => {
    expect(hourLabel('2026-12-06T09:00', 'en-US')).toBe('9 AM')
    expect(hourLabel('2026-12-06T21:00', 'en-US')).toBe('9 PM')
    expect(hourLabel('2026-12-07T00:00', 'en-US')).toBe('12 AM')
  })

  it('marks the start of each day on the axis', () => {
    expect(hourTickLabel('2026-12-06T09:00', true, 'en-US')).toBe('Now')
    expect(hourTickLabel('2026-12-07T00:00', false, 'en-US')).toBe('Mon')
    expect(hourTickLabel('2026-12-07T03:00', false, 'en-US')).toBe('3 AM')
  })

  it('titles each page of hours', () => {
    const page = [{ time: '2026-12-07T09:00' }, { time: '2026-12-08T08:00' }]
    expect(pageTitle(page, 0, 'en-US')).toBe('Next 24 hours')
    expect(pageTitle(page, 1, 'en-US')).toBe('Mon 9 AM – Tue 8 AM')
  })

  it('finds the first extremes', () => {
    expect(extremes([3, 9, 1, 9, 1])).toEqual({ maxIndex: 1, minIndex: 2 })
  })

  it('names compass points', () => {
    expect(compassPoint(0)).toBe('N')
    expect(compassPoint(135)).toBe('SE')
    expect(compassPoint(350)).toBe('N')
    expect(compassPoint(-90)).toBe('W')
  })
})

describe('hourly forecast', () => {
  it('requests the next 72 hours in matching units', () => {
    const f = new URL(forecastUrl(51.5, -0.13, 'fahrenheit')).searchParams
    expect(f.get('forecast_hours')).toBe('72')
    expect(f.get('hourly')).toContain('wind_gusts_10m')
    expect(f.get('precipitation_unit')).toBe('inch')
    expect(new URL(forecastUrl(51.5, -0.13, 'celsius')).searchParams.get('precipitation_unit')).toBe('mm')
  })

  it('parses hourly points, filling gaps', () => {
    const forecast = parseForecast({
      current: { temperature_2m: 51, apparent_temperature: 49, relative_humidity_2m: 70, wind_speed_10m: 7, weather_code: 3, is_day: 1 },
      daily: { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_probability_max: [] },
      hourly: {
        time: ['2026-12-06T08:00', '2026-12-06T09:00'],
        temperature_2m: [51.2, 52],
        weather_code: [3, 53],
        is_day: [1, 1],
        precipitation_probability: [1, null],
        precipitation: [0, 0.028],
        wind_speed_10m: [6.8, 9],
        wind_gusts_10m: [21.3, null],
        wind_direction_10m: [85, null],
      },
    })
    expect(forecast.hourly).toEqual([
      { time: '2026-12-06T08:00', temperature: 51.2, code: 3, isDay: true, precipChance: 1, precipAmount: 0, wind: 6.8, gusts: 21.3, windDirection: 85 },
      { time: '2026-12-06T09:00', temperature: 52, code: 53, isDay: true, precipChance: 0, precipAmount: 0.028, wind: 9, gusts: 9, windDirection: 0 },
    ])
  })
})
