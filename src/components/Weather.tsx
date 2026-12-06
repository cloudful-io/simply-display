'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ClientConfig } from '@/lib/config'
import { describeWeatherCode, fetchForecast, fetchPlaceName } from '@/lib/weather'
import { usePolling } from './hooks'
import { WeatherIcon } from './icons'

interface Place {
  latitude: number
  longitude: number
  name: string
}

const STORAGE_KEY = 'sd:last-location'
// Bump the version when the naming rules change, so old cached names are looked up again.
const NAME_KEY = 'sd:place-name:v2'

function useLocation(fallback: ClientConfig['fallbackLocation']) {
  const [place, setPlace] = useState<Place | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const cached = window.localStorage.getItem(STORAGE_KEY)
    const applyFallback = (reason: string) => {
      if (cached) setPlace(JSON.parse(cached) as Place)
      else if (fallback) setPlace(fallback)
      else setError(reason)
    }
    if (!('geolocation' in navigator)) {
      applyFallback('Location is not available on this device.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, name: '' }
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        setPlace(next)
      },
      () => applyFallback('Allow location access, or set FALLBACK_LATITUDE/LONGITUDE.'),
      { maximumAge: 60 * 60 * 1000, timeout: 15_000 },
    )
  }, [fallback])

  return { place, error }
}

/** City name for the place: the configured name, else a cached or freshly looked-up one. */
function usePlaceName(place: Place | null): string {
  const [looked, setLooked] = useState<{ key: string; name: string } | null>(null)
  const key = place ? `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}` : ''

  useEffect(() => {
    if (!place || place.name) return
    let cancelled = false
    const cached = window.localStorage.getItem(NAME_KEY)
    const parsed = cached ? (JSON.parse(cached) as { key: string; name: string }) : null
    if (parsed?.key === key) {
      queueMicrotask(() => !cancelled && setLooked(parsed))
      return () => {
        cancelled = true
      }
    }
    fetchPlaceName(place.latitude, place.longitude).then(
      (name) => {
        if (cancelled || !name) return
        const next = { key, name }
        window.localStorage.setItem(NAME_KEY, JSON.stringify(next))
        setLooked(next)
      },
      () => {}, // No name is fine; the weather still shows.
    )
    return () => {
      cancelled = true
    }
  }, [place, key])

  if (place?.name) return place.name
  return looked?.key === key ? looked.name : ''
}

export default function Weather({ config }: { config: ClientConfig }) {
  const { place, error: locationError } = useLocation(config.fallbackLocation)
  const placeName = usePlaceName(place)
  const load = useCallback(
    () => fetchForecast(place!.latitude, place!.longitude, config.temperatureUnit),
    [place, config.temperatureUnit],
  )
  const { data: forecast, error } = usePolling(place ? load : null, 15 * 60 * 1000)
  const windUnit = config.temperatureUnit === 'fahrenheit' ? 'mph' : 'km/h'

  if (!forecast) {
    return <div className="weather card muted">{locationError ?? error ?? 'Loading weather…'}</div>
  }

  const now = describeWeatherCode(forecast.current.code, forecast.current.isDay)
  return (
    <div className="weather card">
      <h2 className="card-title">
        <WeatherIcon className="card-icon" />
        {placeName || 'Weather'}
      </h2>
      <div className="weather-now">
        <span className="weather-icon" aria-hidden>
          {now.icon}
        </span>
        <div>
          <div className="weather-temp">{Math.round(forecast.current.temperature)}°</div>
          <div className="weather-label">{now.label}</div>
        </div>
      </div>
      <div className="weather-details">
        <span>Feels like {Math.round(forecast.current.feelsLike)}°</span>
        <span>Humidity {Math.round(forecast.current.humidity)}%</span>
        <span>
          Wind {Math.round(forecast.current.wind)} {windUnit}
        </span>
      </div>
      <ul className="weather-days">
        {forecast.daily.map((day, i) => {
          const info = describeWeatherCode(day.code)
          const label =
            i === 0 ? 'Today' : new Date(`${day.date}T12:00:00`).toLocaleDateString([], { weekday: 'short' })
          return (
            <li key={day.date}>
              <span className="wd-name">{label}</span>
              <span className="wd-icon" aria-label={info.label}>
                {info.icon}
              </span>
              <span className="wd-range">
                {Math.round(day.high)}° <span className="muted">{Math.round(day.low)}°</span>
              </span>
              <span className="wd-rain">💧{Math.round(day.precipitation)}%</span>
            </li>
          )
        })}
      </ul>
      {error ? <div className="stale">Weather may be out of date</div> : null}
    </div>
  )
}
