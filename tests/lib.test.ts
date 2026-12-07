import { describe, expect, it } from 'vitest'
import { authMode, isPublicPath, isValidCookie, isValidToken, tokenDigest } from '@/lib/auth'
import { calendarUrls, readClientConfig } from '@/lib/config'
import { addDays, dayKey, isValidTimeZone } from '@/lib/dates'
import { citySearchUrl, describeWeatherCode, formatPlaceName, parseCitySearch, parseForecast, reverseGeocodeUrl, searchCities } from '@/lib/weather'

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv

describe('auth', () => {
  it('is open in development and refuses production without a token', () => {
    expect(authMode(env({ NODE_ENV: 'development' }))).toBe('open')
    expect(authMode(env({ NODE_ENV: 'production' }))).toBe('misconfigured')
    expect(authMode(env({ NODE_ENV: 'production', ACCESS_TOKEN: 'a'.repeat(24) }))).toBe('locked')
  })

  it('refuses short tokens and the old example placeholder in every environment', () => {
    for (const NODE_ENV of ['development', 'production']) {
      expect(authMode(env({ NODE_ENV, ACCESS_TOKEN: 'a'.repeat(23) }))).toBe('misconfigured')
      expect(authMode(env({ NODE_ENV, ACCESS_TOKEN: 'change-me-to-a-long-random-string' }))).toBe('misconfigured')
    }
  })

  it('treats only the exact public paths as public', () => {
    for (const p of ['/login', '/api/login', '/privacy', '/terms', '/icon.svg', '/manifest.webmanifest', '/favicon.ico']) expect(isPublicPath(p)).toBe(true)
    for (const p of ['/', '/loginx', '/login/extra', '/api/login-admin', '/api/loginx', '/icon.svgx', '/api/calendar', '/privacy/x', '/privacy/', '/terms.json', '/terms/x', '/Privacy', '/TERMS']) {
      expect(isPublicPath(p)).toBe(false)
    }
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
    expect(readClientConfig(env({}))).toEqual({ temperatureUnit: 'fahrenheit', fallbackLocation: null, idleSeconds: 60, slideSeconds: 15, familyMembers: [] })
  })

  it('reads overrides', () => {
    const config = readClientConfig(
      env({ TEMPERATURE_UNIT: 'celsius', FALLBACK_LATITUDE: '40.7', FALLBACK_LONGITUDE: '-74', FALLBACK_LOCATION_NAME: 'NYC', IDLE_SECONDS: '30', SLIDE_SECONDS: 'abc', FAMILY_MEMBERS: 'Mia,Dad=Will' }),
    )
    expect(config).toEqual({ temperatureUnit: 'celsius', fallbackLocation: { latitude: 40.7, longitude: -74, name: 'NYC' }, idleSeconds: 30, slideSeconds: 15, familyMembers: [{ name: 'Mia', label: 'M' }, { name: 'Dad', label: 'D' }] })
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

describe('place names', () => {
  it('uses short state codes in the US, Canada and Australia', () => {
    expect(formatPlaceName({ city: 'New York City', locality: 'Manhattan', principalSubdivision: 'New York', principalSubdivisionCode: 'US-NY', countryCode: 'US' })).toBe('New York City, NY')
    expect(formatPlaceName({ city: 'Toronto', principalSubdivision: 'Ontario', principalSubdivisionCode: 'CA-ON', countryCode: 'CA' })).toBe('Toronto, ON')
  })

  it('uses the region name elsewhere', () => {
    expect(formatPlaceName({ city: 'London', principalSubdivision: 'England', principalSubdivisionCode: 'GB-ENG', countryCode: 'GB' })).toBe('London, England')
  })

  it('falls back to locality, then region, then nothing', () => {
    expect(formatPlaceName({ city: '', locality: 'Smallville', principalSubdivision: 'Kansas', principalSubdivisionCode: 'US-KS', countryCode: 'US' })).toBe('Smallville, KS')
    expect(formatPlaceName({ city: '', locality: '', principalSubdivision: 'Nunavut', countryCode: 'XX' })).toBe('Nunavut')
    expect(formatPlaceName({ city: 'Singapore', principalSubdivision: 'Singapore', countryCode: 'SG' })).toBe('Singapore')
    expect(formatPlaceName({})).toBe('')
  })

  it('uses the town, not the metro area, outside city limits', () => {
    const admin = (...names: string[]) => ({ administrative: names.map((name) => ({ name })) })
    // Shaped like the lookup service's responses (trimmed).
    expect(
      formatPlaceName({ city: 'Chicago', locality: 'Evanston', principalSubdivisionCode: 'US-IL', countryCode: 'US', localityInfo: admin('United States of America', 'Illinois', 'Cook County') }),
    ).toBe('Evanston, IL')
    expect(
      formatPlaceName({ city: 'Washington', locality: 'Arlington', principalSubdivisionCode: 'US-VA', countryCode: 'US', localityInfo: admin('United States of America', 'Virginia', 'Arlington County') }),
    ).toBe('Arlington, VA')
    expect(
      formatPlaceName({ city: 'New York City', locality: 'Brooklyn', principalSubdivisionCode: 'US-NY', countryCode: 'US', localityInfo: admin('United States of America', 'New York', 'New York City', 'Kings County', 'Brooklyn') }),
    ).toBe('New York City, NY')
    expect(
      formatPlaceName({ city: 'Austin', locality: 'Austin', principalSubdivisionCode: 'US-TX', countryCode: 'US', localityInfo: admin('United States of America', 'Texas', 'Travis County', 'Austin') }),
    ).toBe('Austin, TX')
    expect(
      formatPlaceName({ city: 'Washington', locality: 'Golden Triangle', principalSubdivisionCode: 'US-DC', countryCode: 'US', localityInfo: admin('United States of America', 'District of Columbia', 'Ward 2') }),
    ).toBe('Washington, DC')
  })

  it('rounds coordinates in the lookup URL', () => {
    const url = new URL(reverseGeocodeUrl(40.712776, -74.005974))
    expect(url.searchParams.get('latitude')).toBe('40.71')
    expect(url.searchParams.get('longitude')).toBe('-74.01')
  })
})

describe('city search', () => {
  // Trimmed real results from Open-Meteo for "Paris".
  const paris = {
    results: [
      { id: 2988507, name: 'Paris', admin1: 'Île-de-France Region', country: 'France', country_code: 'FR', latitude: 48.85341, longitude: 2.3488 },
      { id: 4717560, name: 'Paris', admin1: 'Texas', country: 'United States', country_code: 'US', latitude: 33.66094, longitude: -95.55551 },
    ],
  }

  it('labels results so same-named places can be told apart', () => {
    expect(parseCitySearch(paris)).toEqual([
      { id: 2988507, latitude: 48.85341, longitude: 2.3488, name: 'Paris, France', detail: 'Île-de-France Region, France' },
      { id: 4717560, latitude: 33.66094, longitude: -95.55551, name: 'Paris, TX', detail: 'Texas, United States' },
    ])
  })

  it('handles city-states and missing fields', () => {
    expect(parseCitySearch({ results: [{ id: 1, name: 'Singapore', country: 'Singapore', admin1: 'Singapore', latitude: 1.29, longitude: 103.85 }] })[0]).toMatchObject({ name: 'Singapore', detail: '' })
    expect(parseCitySearch({ results: [{ id: 2, name: 'Nowhere', latitude: 0, longitude: 0 }] })[0]).toMatchObject({ name: 'Nowhere', detail: '' })
    expect(parseCitySearch({})).toEqual([])
  })

  it('builds the search URL and skips very short queries', async () => {
    const url = new URL(citySearchUrl('  San Francisco '))
    expect(url.hostname).toBe('geocoding-api.open-meteo.com')
    expect(url.searchParams.get('name')).toBe('San Francisco')
    expect(await searchCities('a')).toEqual([])
  })
})
