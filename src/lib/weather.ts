import type { TemperatureUnit } from './config'

export interface WeatherInfo {
  label: string
  icon: string
}

/** WMO weather interpretation codes, as used by Open-Meteo. */
export function describeWeatherCode(code: number, isDay = true): WeatherInfo {
  const clear = isDay ? '☀️' : '🌙'
  if (code === 0) return { label: 'Clear', icon: clear }
  if (code === 1) return { label: 'Mostly clear', icon: isDay ? '🌤️' : '🌙' }
  if (code === 2) return { label: 'Partly cloudy', icon: '⛅' }
  if (code === 3) return { label: 'Overcast', icon: '☁️' }
  if (code === 45 || code === 48) return { label: 'Fog', icon: '🌫️' }
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: '🌦️' }
  if (code >= 61 && code <= 67) return { label: code >= 65 ? 'Heavy rain' : 'Rain', icon: '🌧️' }
  if (code >= 71 && code <= 77) return { label: 'Snow', icon: '🌨️' }
  if (code >= 80 && code <= 82) return { label: 'Showers', icon: '🌦️' }
  if (code === 85 || code === 86) return { label: 'Snow showers', icon: '🌨️' }
  if (code >= 95 && code <= 99) return { label: 'Thunderstorm', icon: '⛈️' }
  return { label: 'Unknown', icon: '🌡️' }
}

export interface HourlyPoint {
  /** Local time at the forecast location, "YYYY-MM-DDTHH:mm". */
  time: string
  temperature: number
  code: number
  isDay: boolean
  /** Chance of precipitation, 0-100. */
  precipChance: number
  /** Precipitation amount in the forecast's precipitation unit (inch or mm). */
  precipAmount: number
  wind: number
  gusts: number
  /** Direction the wind comes from, degrees clockwise from north. */
  windDirection: number
}

export interface Forecast {
  current: { temperature: number; feelsLike: number; humidity: number; wind: number; code: number; isDay: boolean }
  /** FORECAST_DAYS days, starting with today at the forecast location. */
  daily: { date: string; code: number; high: number; low: number; precipitation: number }[]
  /** The next FORECAST_HOURS hours, starting with the current hour. */
  hourly: HourlyPoint[]
}

export type CurrentWeather = Forecast['current']

interface OpenMeteoResponse {
  current: {
    temperature_2m: number
    apparent_temperature: number
    relative_humidity_2m: number
    wind_speed_10m: number
    weather_code: number
    is_day: number
  }
  daily: {
    time: string[]
    weather_code: number[]
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    precipitation_probability_max: (number | null)[]
  }
  hourly?: {
    time: string[]
    temperature_2m: number[]
    weather_code: number[]
    is_day: number[]
    precipitation_probability: (number | null)[]
    precipitation: (number | null)[]
    wind_speed_10m: number[]
    wind_gusts_10m: (number | null)[]
    wind_direction_10m: (number | null)[]
  }
}

/** Days in the forecast: five pages of three. Open-Meteo forecasts at most 16. */
export const FORECAST_DAYS = 15
/** Hours in the hourly view: a week. Hour by hour further out isn't worth showing. */
export const FORECAST_HOURS = 168
/** Days on one page of the weather card, as in the calendar. */
export const PAGE_DAYS = 3
/** Hours on one page of the hourly view. */
export const PAGE_HOURS = 24
/** Days counted from today (0) at and after this index are shown as less certain. */
export const CERTAIN_DAYS = 7

export function forecastUrl(latitude: number, longitude: number, unit: TemperatureUnit): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(3),
    longitude: longitude.toFixed(3),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    hourly:
      'temperature_2m,weather_code,is_day,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    timezone: 'auto',
    forecast_days: String(FORECAST_DAYS),
    forecast_hours: String(FORECAST_HOURS),
    temperature_unit: unit,
    wind_speed_unit: unit === 'fahrenheit' ? 'mph' : 'kmh',
    precipitation_unit: unit === 'fahrenheit' ? 'inch' : 'mm',
  })
  return `https://api.open-meteo.com/v1/forecast?${params}`
}

export function parseForecast(data: OpenMeteoResponse): Forecast {
  const c = data.current
  return {
    current: {
      temperature: c.temperature_2m,
      feelsLike: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      wind: c.wind_speed_10m,
      code: c.weather_code,
      isDay: c.is_day === 1,
    },
    daily: data.daily.time.map((date, i) => ({
      date,
      code: data.daily.weather_code[i],
      high: data.daily.temperature_2m_max[i],
      low: data.daily.temperature_2m_min[i],
      precipitation: data.daily.precipitation_probability_max[i] ?? 0,
    })),
    hourly: (data.hourly?.time ?? []).map((time, i) => {
      const h = data.hourly!
      return {
        time,
        temperature: h.temperature_2m[i],
        code: h.weather_code[i],
        isDay: h.is_day[i] === 1,
        precipChance: h.precipitation_probability[i] ?? 0,
        precipAmount: h.precipitation[i] ?? 0,
        wind: h.wind_speed_10m[i],
        gusts: h.wind_gusts_10m[i] ?? h.wind_speed_10m[i],
        windDirection: h.wind_direction_10m[i] ?? 0,
      }
    }),
  }
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** "SE" for 135°: the direction the wind blows from. */
export function compassPoint(degrees: number): string {
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]
}

export async function fetchForecast(latitude: number, longitude: number, unit: TemperatureUnit): Promise<Forecast> {
  const res = await fetch(forecastUrl(latitude, longitude, unit))
  if (!res.ok) throw new Error(`Weather request failed with status ${res.status}`)
  return parseForecast((await res.json()) as OpenMeteoResponse)
}

/** Free, keyless reverse geocoding meant for browser use. Coordinates are rounded to ~1 km. */
export function reverseGeocodeUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(2),
    longitude: longitude.toFixed(2),
    localityLanguage: 'en',
  })
  return `https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`
}

export interface ReverseGeocodeResponse {
  city?: string
  locality?: string
  principalSubdivision?: string
  principalSubdivisionCode?: string
  countryCode?: string
  countryName?: string
  localityInfo?: { administrative?: { name?: string }[] }
}

// Countries where the short state/province code reads naturally ("Austin, TX").
const SHORT_REGION_COUNTRIES = new Set(['US', 'CA', 'AU'])

/**
 * `city` can be the metro area: a suburb such as Evanston, IL can come back as city "Chicago", locality "Evanston".
 * Trust it only when the point lies inside that city's boundary (it appears among the
 * administrative areas); otherwise the locality is the town people would name.
 */
function townName(data: ReverseGeocodeResponse): string {
  const city = data.city?.trim() ?? ''
  const locality = data.locality?.trim() ?? ''
  const admin = data.localityInfo?.administrative
  if (!city) return locality
  if (!admin || !locality) return city
  // Washington, DC is its own first-level subdivision, so it never appears as a city boundary.
  const insideCity = data.principalSubdivisionCode === 'US-DC' || admin.some((a) => a.name?.trim() === city)
  return insideCity ? city : locality
}

/** "New York City, NY", "Evanston, IL", "London, England"; empty string if nothing usable came back. */
export function formatPlaceName(data: ReverseGeocodeResponse): string {
  const town = townName(data)
  const code = data.principalSubdivisionCode?.split('-')[1] ?? ''
  const region =
    data.countryCode && SHORT_REGION_COUNTRIES.has(data.countryCode) && code
      ? code
      : data.principalSubdivision?.trim() || data.countryName?.trim() || ''
  if (town && region && town !== region) return `${town}, ${region}`
  return town || region
}

export async function fetchPlaceName(latitude: number, longitude: number): Promise<string> {
  const res = await fetch(reverseGeocodeUrl(latitude, longitude))
  if (!res.ok) throw new Error(`Place lookup failed with status ${res.status}`)
  return formatPlaceName((await res.json()) as ReverseGeocodeResponse)
}

const US_STATES: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT',
  Delaware: 'DE', 'District of Columbia': 'DC', 'Washington, D.C.': 'DC', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI',
  Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME',
  Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO',
  Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM',
  'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR',
  Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN',
  Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV',
  Wisconsin: 'WI', Wyoming: 'WY', 'Puerto Rico': 'PR',
}

export interface CitySearchResult {
  id: number
  latitude: number
  longitude: number
  /** Short name for the weather card: "Paris, TX", "Paris, France". */
  name: string
  /** Second line in the result list, to tell same-named places apart: "Texas, United States". */
  detail: string
}

interface GeocodingResponse {
  results?: {
    id: number
    name: string
    latitude: number
    longitude: number
    admin1?: string
    country?: string
    country_code?: string
  }[]
}

/** Open-Meteo's free, keyless place search (same provider as the forecast). */
export function citySearchUrl(query: string): string {
  const params = new URLSearchParams({ name: query.trim(), count: '8', language: 'en', format: 'json' })
  return `https://geocoding-api.open-meteo.com/v1/search?${params}`
}

export function parseCitySearch(data: GeocodingResponse): CitySearchResult[] {
  return (data.results ?? []).map((r) => {
    const region = r.admin1?.trim() ?? ''
    const country = r.country?.trim() ?? ''
    const state = r.country_code === 'US' ? US_STATES[region] : undefined
    const suffix = state ?? (country || region)
    return {
      id: r.id,
      latitude: r.latitude,
      longitude: r.longitude,
      name: suffix && suffix !== r.name ? `${r.name}, ${suffix}` : r.name,
      detail: [region, country].filter((part, i, all) => part && part !== r.name && all.indexOf(part) === i).join(', '),
    }
  })
}

export async function searchCities(query: string, signal?: AbortSignal): Promise<CitySearchResult[]> {
  if (query.trim().length < 2) return []
  const res = await fetch(citySearchUrl(query), { signal })
  if (!res.ok) throw new Error(`City search failed with status ${res.status}`)
  return parseCitySearch((await res.json()) as GeocodingResponse)
}

/** How many pages of PAGE_DAYS the days fill. */
export function dayPageCount(dayCount: number): number {
  return Math.max(1, Math.ceil(dayCount / PAGE_DAYS))
}

/** True for days far enough ahead that the forecast is only a rough guide. */
export function isLessCertain(dayIndex: number): boolean {
  return dayIndex >= CERTAIN_DAYS
}

const noon = (date: string) => new Date(`${date}T12:00:00`)

/** "Today" for the first day, then the weekday and date: "Wed 16". */
export function dayLabel(date: string, dayIndex: number, locale?: string): string {
  if (dayIndex === 0) return 'Today'
  // Built from parts: some engines format { weekday, day } together as "16 Wed".
  const d = noon(date)
  return `${d.toLocaleDateString(locale, { weekday: 'short' })} ${d.toLocaleDateString(locale, { day: 'numeric' })}`
}

/** "Next 3 days" on the first page, else the page's dates: "Dec 15 – 17", or "Dec 30 – Jan 1" across months. */
export function dayRangeLabel(dates: string[], page: number, locale?: string): string {
  if (page === 0 || dates.length === 0) return `Next ${PAGE_DAYS} days`
  const first = noon(dates[0])
  const last = noon(dates[dates.length - 1])
  const start = first.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
  if (dates.length === 1) return start
  const sameMonth = first.getMonth() === last.getMonth()
  const end = last.toLocaleDateString(locale, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })
  return `${start} – ${end}`
}

/**
 * The hourly view's page for a day: the page holding that day's noon, else its first hour (today's noon may
 * have passed). -1 when the hours don't reach the day.
 */
export function hourlyPageForDay(hours: { time: string }[], date: string): number {
  let index = hours.findIndex((h) => h.time === `${date}T12:00`)
  if (index < 0) index = hours.findIndex((h) => h.time.startsWith(date))
  return index < 0 ? -1 : Math.floor(index / PAGE_HOURS)
}
