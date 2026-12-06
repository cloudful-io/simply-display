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

export interface Forecast {
  current: { temperature: number; feelsLike: number; humidity: number; wind: number; code: number; isDay: boolean }
  daily: { date: string; code: number; high: number; low: number; precipitation: number }[]
}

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
}

export function forecastUrl(latitude: number, longitude: number, unit: TemperatureUnit): string {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(3),
    longitude: longitude.toFixed(3),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '3',
    temperature_unit: unit,
    wind_speed_unit: unit === 'fahrenheit' ? 'mph' : 'kmh',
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
  }
}

export async function fetchForecast(latitude: number, longitude: number, unit: TemperatureUnit): Promise<Forecast> {
  const res = await fetch(forecastUrl(latitude, longitude, unit))
  if (!res.ok) throw new Error(`Weather request failed with status ${res.status}`)
  return parseForecast((await res.json()) as OpenMeteoResponse)
}
