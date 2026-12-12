'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClientConfig } from '@/lib/config'
import type { ListsView } from '@/lib/householdLists'
import type { CitySearchResult, CurrentWeather } from '@/lib/weather'
import Slideshow from './Slideshow'
import Dashboard from './Dashboard'
import { getJson, usePolling, useWakeLock } from './hooks'
import { useListTicks } from './Lists'

type Mode = 'photos' | 'dashboard'

const loadLists = () => getJson<ListsView>('/api/lists')

export default function Display({ config }: { config: ClientConfig }) {
  const [mode, setMode] = useState<Mode>('photos')
  // A city searched on the dashboard is temporary: going back to photos returns to the tablet's location.
  const [weatherCity, setWeatherCity] = useState<CitySearchResult | null>(null)
  // The weather card's reading for the tablet's own location, shown on the slideshow too.
  const [localWeather, setLocalWeather] = useState<CurrentWeather | null>(null)
  // Bumped on every return to photos so pop-ups opened on the dashboard don't reappear next time.
  const [session, setSession] = useState(0)
  const idleTimer = useRef<number | undefined>(undefined)
  const shownAt = useRef(0)
  useWakeLock()
  // The household's lists, checked every minute (the server shares one read per list among its tablets), and
  // items ticked off here. The dashboard's Lists tab and the slideshow's due-today note both use them.
  const lists = usePolling(loadLists, 60 * 1000)
  const ticks = useListTicks()

  const showPhotos = useCallback(() => {
    window.clearTimeout(idleTimer.current)
    setMode('photos')
    setWeatherCity(null)
    setSession((s) => s + 1)
  }, [])

  const engage = useCallback(() => {
    setMode((current) => {
      if (current === 'photos') shownAt.current = Date.now()
      return 'dashboard'
    })
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(showPhotos, config.idleSeconds * 1000)
  }, [config.idleSeconds, showPhotos])

  useEffect(() => {
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, engage, { passive: true }))
    return () => {
      events.forEach((e) => window.removeEventListener(e, engage))
      window.clearTimeout(idleTimer.current)
    }
  }, [engage])

  // Ignore the tap that woke the dashboard so it can't also press something there.
  const isWakingTap = useCallback(() => Date.now() - shownAt.current < 600, [])
  const requestPhotos = useCallback(() => {
    if (!isWakingTap()) showPhotos()
  }, [showPhotos, isWakingTap])

  return (
    <main className="display" data-mode={mode}>
      <Slideshow slideSeconds={config.slideSeconds} weather={localWeather} lists={lists.data} isTaskDone={ticks.isDone} />
      <Dashboard
        config={config}
        visible={mode === 'dashboard'}
        onShowPhotos={requestPhotos}
        weatherCity={weatherCity}
        onWeatherCityChange={setWeatherCity}
        session={session}
        isWakingTap={isWakingTap}
        onLocalWeather={setLocalWeather}
        lists={lists}
        ticks={ticks}
      />
    </main>
  )
}
