'use client'

import type { MouseEvent } from 'react'
import type { ClientConfig } from '@/lib/config'
import type { CitySearchResult, CurrentWeather } from '@/lib/weather'
import Weather from './Weather'
import Agenda from './Agenda'
import { useNow } from './hooks'
import { PhotosIcon } from './icons'

interface Props {
  config: ClientConfig
  visible: boolean
  onShowPhotos: () => void
  weatherCity: CitySearchResult | null
  onWeatherCityChange: (city: CitySearchResult | null) => void
  session: number
  isWakingTap: () => boolean
  onLocalWeather: (weather: CurrentWeather) => void
}

// Taps inside these keep the dashboard: the cards (the whole calendar column counts, so a
// swipe between day cards doesn't leave), controls, and pop-ups with their backdrops.
const KEEP_DASHBOARD = '.card, .agenda, button, a, input, [role="dialog"], .overlay-backdrop, .city-search-backdrop'

export default function Dashboard({
  config,
  visible,
  onShowPhotos,
  weatherCity,
  onWeatherCityChange,
  session,
  isWakingTap,
  onLocalWeather,
}: Props) {
  const now = useNow(1000)
  const onBackgroundClick = (e: MouseEvent<HTMLElement>) => {
    if (e.target instanceof Element && e.target.closest(KEEP_DASHBOARD)) return
    onShowPhotos()
  }
  return (
    <section className="dashboard" aria-hidden={!visible} onClick={onBackgroundClick}>
      <div className="dash-left">
        <header className="dash-clock">
          <div className="dash-time">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
          <div className="dash-date">{now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        </header>
        <Weather
          config={config}
          city={weatherCity}
          onCityChange={onWeatherCityChange}
          session={session}
          isWakingTap={isWakingTap}
          onLocalWeather={onLocalWeather}
        />
      </div>
      <div className="dash-right">
        <Agenda session={session} isWakingTap={isWakingTap} members={config.familyMembers} />
      </div>
      <div className="photos-hint" role="img" aria-label="Tap outside the cards for photos">
        <PhotosIcon />
      </div>
    </section>
  )
}
