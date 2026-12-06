import { describe, expect, it } from 'vitest'
import { authMode, isValidCookie, isValidToken, tokenDigest } from '@/lib/auth'
import { calendarUrls, readClientConfig } from '@/lib/config'
import { addDays, dayKey, isValidTimeZone } from '@/lib/dates'
import { describeWeatherCode, parseForecast } from '@/lib/weather'

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv

describe('auth', () => {
  it('is open in development and refuses production without a token', () => {
    expect(authMode(env({ NODE_ENV: 'development' }))).toBe('open')
    expect(authMode(env({ NODE_ENV: 'production' }))).toBe('misconfigured')
    expect(authMode(env({ NODE_ENV: 'production', ACCESS_TOKEN: 'x' }))).toBe('locked')
  })

  it('validates tokens and cookies', async () => {
    expect(await isValidToken('secret', 'secret')).toBe(true)
    expect(await isValidToken('wrong', 'secret')).toBe(false)
    const cookie = await tokenDigest('secret')
    expect(cookie).not.toContain('secret')
    expect(await isValidCookie(cookie, 'secret')).toBe(true)
    expect(await isValidCookie(cookie, 'other')).toBe(false)
    expect(await isValidCookie(undefined, 'secret')).toBe(false)
  })
})

describe('config', () => {
  it('uses defaults', () => {
    expect(readClientConfig(env({}))).toEqual({ temperatureUnit: 'fahrenheit', fallbackLocation: null, idleSeconds: 60, slideSeconds: 15 })
  })

  it('reads overrides', () => {
    const config = readClientConfig(
      env({ TEMPERATURE_UNIT: 'celsius', FALLBACK_LATITUDE: '40.7', FALLBACK_LONGITUDE: '-74', FALLBACK_LOCATION_NAME: 'NYC', IDLE_SECONDS: '30', SLIDE_SECONDS: 'abc' }),
    )
    expect(config).toEqual({ temperatureUnit: 'celsius', fallbackLocation: { latitude: 40.7, longitude: -74, name: 'NYC' }, idleSeconds: 30, slideSeconds: 15 })
  })

  it('splits calendar URLs', () => {
    expect(calendarUrls(env({ GOOGLE_CALENDAR_ICS_URLS: ' https://a/x.ics , ,https://b/y.ics' }))).toEqual(['https://a/x.ics', 'https://b/y.ics'])
  })
})

describe('dates', () => {
  it('computes day keys per time zone', () => {
    const instant = new Date('2026-12-06T03:00:00Z')
    expect(dayKey(instant, 'UTC')).toBe('2026-12-06')
    expect(dayKey(instant, 'America/Los_Angeles')).toBe('2026-12-05')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(isValidTimeZone('Europe/London')).toBe(true)
    expect(isValidTimeZone('Not/AZone')).toBe(false)
  })
})

describe('weather', () => {
  it('describes WMO codes', () => {
    expect(describeWeatherCode(0).label).toBe('Clear')
    expect(describeWeatherCode(0, false).icon).toBe('🌙')
    expect(describeWeatherCode(63).label).toBe('Rain')
    expect(describeWeatherCode(95).label).toBe('Thunderstorm')
    expect(describeWeatherCode(999).label).toBe('Unknown')
  })

  it('parses an Open-Meteo response', () => {
    const forecast = parseForecast({
      current: { temperature_2m: 41.2, apparent_temperature: 36, relative_humidity_2m: 70, wind_speed_10m: 8, weather_code: 3, is_day: 1 },
      daily: { time: ['2026-12-05'], weather_code: [61], temperature_2m_max: [44], temperature_2m_min: [33], precipitation_probability_max: [null] },
    })
    expect(forecast.current).toMatchObject({ temperature: 41.2, isDay: true, code: 3 })
    expect(forecast.daily).toEqual([{ date: '2026-12-05', code: 61, high: 44, low: 33, precipitation: 0 }])
  })
})
