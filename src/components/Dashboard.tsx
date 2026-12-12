'use client'

import { useState, type MouseEvent } from 'react'
import type { ClientConfig } from '@/lib/config'
import type { ListsView } from '@/lib/householdLists'
import type { CitySearchResult, CurrentWeather } from '@/lib/weather'
import Weather from './Weather'
import Agenda from './Agenda'
import { getJson, useNow, usePolling } from './hooks'
import Lists from './Lists'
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
const KEEP_DASHBOARD = '.card, .agenda, .lists, .dash-tabs, button, a, input, label, [role="dialog"], .overlay-backdrop, .city-search-backdrop'

const loadLists = () => getJson<ListsView>('/api/lists')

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
  // The household's lists, checked every minute (the server shares one read per list among its tablets).
  const lists = usePolling(loadLists, 60 * 1000)
  const hasLists = Boolean(lists.data && lists.data.notice !== 'no-lists' && lists.data.lists.length > 0)
  // Calendar or Lists. Like the pop-ups, it goes back to the calendar when the display returns to photos.
  const [tab, setTab] = useState({ id: 'calendar' as 'calendar' | 'lists', session })
  const showing = hasLists && tab.session === session ? tab.id : 'calendar'
  const choose = (id: 'calendar' | 'lists') => {
    if (!isWakingTap()) setTab({ id, session })
  }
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
        {hasLists ? (
          <div className="dash-tabs segmented" role="tablist" aria-label="Show">
            <button type="button" role="tab" id="dash-tab-calendar" aria-controls="dash-panel-calendar" aria-selected={showing === 'calendar'} onClick={() => choose('calendar')}>
              Calendar
            </button>
            <button type="button" role="tab" id="dash-tab-lists" aria-controls="dash-panel-lists" aria-selected={showing === 'lists'} onClick={() => choose('lists')}>
              Lists
            </button>
          </div>
        ) : null}
        {/* The calendar stays mounted while the lists show, so it keeps its page and data. */}
        <div id="dash-panel-calendar" role={hasLists ? 'tabpanel' : undefined} aria-labelledby={hasLists ? 'dash-tab-calendar' : undefined} hidden={showing !== 'calendar'}>
          <Agenda session={session} isWakingTap={isWakingTap} members={config.familyMembers} />
        </div>
        {hasLists && showing === 'lists' && lists.data ? (
          <div id="dash-panel-lists" role="tabpanel" aria-labelledby="dash-tab-lists">
            <Lists view={lists.data} error={lists.error} reconnect={lists.reconnect} members={config.familyMembers} isWakingTap={isWakingTap} />
          </div>
        ) : null}
      </div>
      <div className="photos-hint" role="img" aria-label="Tap outside the cards for photos">
        <PhotosIcon />
      </div>
    </section>
  )
}
