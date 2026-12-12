'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import type { ClientConfig } from '@/lib/config'
import {
  dayLabel,
  dayPageCount,
  dayRangeLabel,
  describeWeatherCode,
  fetchForecast,
  fetchPlaceName,
  hourlyPageForDay,
  isLessCertain,
  CERTAIN_DAYS,
  PAGE_DAYS,
  type CitySearchResult,
  type CurrentWeather,
  type Forecast,
} from '@/lib/weather'
import { usePolling } from './hooks'
import { ChevronLeftIcon, ChevronRightIcon, LocationIcon, SearchIcon, WeatherIcon } from './icons'
import CitySearch from './CitySearch'
import HourlyDetail from './HourlyDetail'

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
      () => applyFallback('Allow location access, or set a fallback location in Settings (Weather tab).'),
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

interface Props {
  config: ClientConfig
  /** A city picked with the search, shown instead of the tablet's location; null for the tablet's location. */
  city: CitySearchResult | null
  onCityChange: (city: CitySearchResult | null) => void
  /** Changes each time the display goes back to photos; pop-ups opened in an earlier visit stay closed. */
  session: number
  /** True for the tap that woke the dashboard, which must not also open things. */
  isWakingTap: () => boolean
  /** Told the current weather at the tablet's own location (never a searched city), for the slideshow. */
  onLocalWeather?: (weather: CurrentWeather) => void
}

export default function Weather({ config, city, onCityChange, session, isWakingTap, onLocalWeather }: Props) {
  const { place, error: locationError } = useLocation(config.fallbackLocation)
  const placeName = usePlaceName(place)
  const [searchSession, setSearchSession] = useState<number | null>(null)
  // The hourly view, and the page it opens on: 0 from the card, a day's page from that day.
  const [detail, setDetail] = useState<{ session: number; page: number } | null>(null)
  const searching = searchSession === session
  const showingDetail = detail?.session === session

  const target = city ?? place
  const latitude = target?.latitude
  const longitude = target?.longitude
  const targetKey = target ? `${latitude},${longitude}` : ''
  const load = useCallback(
    async (): Promise<{ key: string; forecast: Forecast }> => ({
      key: `${latitude},${longitude}`,
      forecast: await fetchForecast(latitude!, longitude!, config.temperatureUnit),
    }),
    [latitude, longitude, config.temperatureUnit],
  )
  const { data, error } = usePolling(target ? load : null, 15 * 60 * 1000)
  // Ignore the previous place's forecast while the new one loads.
  const forecast = data?.key === targetKey ? data.forecast : null
  // Like the calendar, paging resets when the display goes back to photos, and for another place.
  const [nav, setNav] = useState({ page: 0, session, key: targetKey })
  const page = nav.session === session && nav.key === targetKey ? nav.page : 0
  const pageCount = forecast ? dayPageCount(forecast.daily.length) : 1
  const goToPage = (next: number) => setNav({ page: Math.max(0, Math.min(pageCount - 1, next)), session, key: targetKey })
  // A swipe across the days pages them, and the click that ends it mustn't also open the hourly view.
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const swipedAt = useRef(0)
  const justSwiped = () => Date.now() - swipedAt.current < 400
  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    swipedAt.current = Date.now()
    if (dx < 0 && page < pageCount - 1) goToPage(page + 1)
    else if (dx > 0 && page > 0) goToPage(page - 1)
  }
  // Only the tablet's own location goes to the slideshow; a failed refresh keeps the last reading there.
  const local = !city && forecast ? forecast.current : null
  useEffect(() => {
    if (local) onLocalWeather?.(local)
  }, [local, onLocalWeather])
  const windUnit = config.temperatureUnit === 'fahrenheit' ? 'mph' : 'km/h'
  const precipUnit = config.temperatureUnit === 'fahrenheit' ? 'in' : 'mm'
  const title = city ? city.name : placeName || 'Weather'
  const canOpenDetail = Boolean(forecast && forecast.hourly.length > 0)
  const openDetail = (hourlyPage = 0) => {
    if (canOpenDetail && !isWakingTap() && !justSwiped()) setDetail({ session, page: hourlyPage })
  }

  return (
    <>
      <div className={canOpenDetail ? 'weather card is-tappable' : 'weather card'} onClick={() => openDetail()}>
        <div className="card-title weather-title">
          {city ? <LocationIcon className="card-icon" /> : <WeatherIcon className="card-icon" />}
          <h2>{title}</h2>
          {city ? (
            <button
              type="button"
              className="chip"
              onClick={(e) => {
                e.stopPropagation()
                onCityChange(null)
              }}
            >
              My location
            </button>
          ) : null}
          <button type="button" className="icon-button" aria-label="Search weather for a city" onClick={(e) => {
              e.stopPropagation()
              setSearchSession(session)
            }}
          >
            <SearchIcon />
          </button>
        </div>
        {forecast ? (
          <>
            <ForecastView forecast={forecast} windUnit={windUnit} />
            <DayPages
              forecast={forecast}
              page={page}
              pageCount={pageCount}
              onPage={(next) => {
                if (!isWakingTap()) goToPage(next)
              }}
              onOpenDay={(hourlyPage) => openDetail(hourlyPage)}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={() => (swipe.current = null)}
            />
            {canOpenDetail ? (
              // The whole card opens the detail; this button is the keyboard and screen-reader way in.
              <button type="button" className="weather-more" aria-label="Show hour-by-hour weather">
                <span className="muted">Tap for hour by hour ›</span>
              </button>
            ) : null}
          </>
        ) : (
          <p className="muted weather-status">{(city ? null : locationError) ?? error ?? 'Loading weather…'}</p>
        )}
        {forecast && error ? <div className="stale">Weather may be out of date</div> : null}
      </div>
      {/* Pop-ups sit outside the card so their taps don't bubble up and reopen the detail. */}
      {showingDetail && forecast ? (
        <HourlyDetail
          place={title === 'Weather' ? '' : title}
          hours={forecast.hourly}
          initialPage={detail.page}
          windUnit={windUnit}
          precipUnit={precipUnit}
          onClose={() => setDetail(null)}
        />
      ) : null}
      {searching ? (
        <CitySearch
          onClose={() => setSearchSession(null)}
          onSelect={(result) => {
            setSearchSession(null)
            onCityChange(result)
          }}
        />
      ) : null}
    </>
  )
}

function ForecastView({ forecast, windUnit }: { forecast: Forecast; windUnit: string }) {
  const now = describeWeatherCode(forecast.current.code, forecast.current.isDay)
  return (
    <>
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
    </>
  )
}

interface DayPagesProps {
  forecast: Forecast
  page: number
  pageCount: number
  onPage: (page: number) => void
  /** Opens the hourly view on the given page. */
  onOpenDay: (hourlyPage: number) => void
  onPointerDown: (e: PointerEvent) => void
  onPointerUp: (e: PointerEvent) => void
  onPointerCancel: () => void
}

/** The daily forecast, PAGE_DAYS at a time, paged with arrows or a swipe like the calendar. */
function DayPages({ forecast, page, pageCount, onPage, onOpenDay, onPointerDown, onPointerUp, onPointerCancel }: DayPagesProps) {
  const first = page * PAGE_DAYS
  const days = forecast.daily.slice(first, first + PAGE_DAYS)
  const range = dayRangeLabel(
    days.map((d) => d.date),
    page,
  )
  const anyUncertain = days.some((_, i) => isLessCertain(first + i))
  // The arrows and Today sit inside the tappable card: their taps mustn't open the hourly view.
  const press = (next: number) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    onPage(next)
  }

  return (
    <div className="weather-pages" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
      <div className="weather-nav">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous days"
          title="Previous days"
          disabled={page === 0}
          onClick={press(page - 1)}
        >
          <ChevronLeftIcon />
        </button>
        <span className="weather-range" aria-live="polite">
          {range}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Next days"
          title="Next days"
          disabled={page >= pageCount - 1}
          onClick={press(page + 1)}
        >
          <ChevronRightIcon />
        </button>
        {page > 0 ? (
          <button type="button" className="chip" onClick={press(0)}>
            Today
          </button>
        ) : null}
      </div>
      <ul className="weather-days">
        {days.map((day, i) => {
          const index = first + i
          const info = describeWeatherCode(day.code)
          const label = dayLabel(day.date, index)
          const uncertain = isLessCertain(index)
          const hourlyPage = hourlyPageForDay(forecast.hourly, day.date)
          const cells = (
            <>
              <span className="wd-name">{label}</span>
              <span className="wd-icon" aria-hidden>
                {info.icon}
              </span>
              <span className="wd-range">
                {Math.round(day.high)}° <span className="muted">{Math.round(day.low)}°</span>
              </span>
              <span className="wd-rain">💧{Math.round(day.precipitation)}%</span>
            </>
          )
          const description = `${label}: ${info.label}, high ${Math.round(day.high)}°, low ${Math.round(day.low)}°, ${Math.round(
            day.precipitation,
          )}% chance of rain${uncertain ? ', less certain' : ''}`
          return (
            <li key={day.date} className={uncertain ? 'is-uncertain' : undefined}>
              {hourlyPage >= 0 ? (
                <button
                  type="button"
                  className="wd-row"
                  aria-label={`${description}. Show hour by hour`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenDay(hourlyPage)
                  }}
                >
                  {cells}
                </button>
              ) : (
                // Beyond the hourly data: a tap falls through to the card, which opens the hourly view at now.
                <div className="wd-row" role="group" aria-label={description}>
                  {cells}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {anyUncertain ? <p className="muted weather-note">Less certain beyond {CERTAIN_DAYS} days</p> : null}
    </div>
  )
}
