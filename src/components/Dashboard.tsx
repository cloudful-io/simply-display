'use client'

import type { ClientConfig } from '@/lib/config'
import type { CitySearchResult } from '@/lib/weather'
import Weather from './Weather'
import Agenda from './Agenda'
import { useNow } from './hooks'

interface Props {
  config: ClientConfig
  visible: boolean
  onShowPhotos: () => void
  weatherCity: CitySearchResult | null
  onWeatherCityChange: (city: CitySearchResult | null) => void
  session: number
  isWakingTap: () => boolean
}

export default function Dashboard({ config, visible, onShowPhotos, weatherCity, onWeatherCityChange, session, isWakingTap }: Props) {
  const now = useNow(1000)
  return (
    <section className="dashboard" aria-hidden={!visible}>
      <div className="dash-left">
        <header className="dash-clock">
          <div className="dash-time">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
          <div className="dash-date">{now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        </header>
        <Weather config={config} city={weatherCity} onCityChange={onWeatherCityChange} session={session} isWakingTap={isWakingTap} />
      </div>
      <div className="dash-right">
        <Agenda session={session} isWakingTap={isWakingTap} />
      </div>
      <button type="button" className="photos-button" onClick={onShowPhotos}>
        Show photos
      </button>
    </section>
  )
}
