'use client'

import { useEffect, useRef, useState } from 'react'
import type { Photo } from '@/lib/photos'
import { describeWeatherCode, type CurrentWeather } from '@/lib/weather'
import { getJson, useNow, usePolling } from './hooks'

const loadPhotos = () => getJson<{ photos: Photo[] }>('/api/photos').then((r) => r.photos)

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

interface Layer {
  key: number
  url: string
}

interface Props {
  slideSeconds: number
  /** The current weather at the tablet's location, once the dashboard's weather card has loaded it. */
  weather: CurrentWeather | null
}

export default function Slideshow({ slideSeconds, weather }: Props) {
  const { data: photos, error } = usePolling(loadPhotos, 60 * 60 * 1000)
  const [layers, setLayers] = useState<Layer[]>([])
  const queue = useRef<Photo[]>([])
  const counter = useRef(0)
  const now = useNow(10_000)

  useEffect(() => {
    if (!photos?.length) return
    queue.current = shuffle(photos)
    let cancelled = false
    let timer: number | undefined

    const advance = () => {
      if (queue.current.length === 0) queue.current = shuffle(photos)
      const url = queue.current.shift()!.url
      const img = new Image()
      const next = () => {
        if (!cancelled) timer = window.setTimeout(advance, slideSeconds * 1000)
      }
      img.onload = () => {
        if (cancelled) return
        counter.current += 1
        setLayers((prev) => [...prev.slice(-1), { key: counter.current, url }])
        next()
      }
      img.onerror = () => {
        if (!cancelled) timer = window.setTimeout(advance, 1000)
      }
      img.src = url
    }
    advance()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [photos, slideSeconds])

  return (
    <section className="slideshow" aria-label="Photo slideshow">
      {layers.map((layer) => (
        <div key={layer.key} className="slide">
          {/* eslint-disable-next-line @next/next/no-img-element -- the household's own copies, already sized */}
          <img className="slide-backdrop" src={layer.url} alt="" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="slide-photo" src={layer.url} alt="" />
        </div>
      ))}
      {layers.length === 0 && error ? <p className="slideshow-error">Photos unavailable: {error}</p> : null}
      {weather ? <WeatherChip weather={weather} /> : null}
      <div className="slide-clock">
        <span className="slide-time">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
        <span className="slide-date">{now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
      </div>
    </section>
  )
}

/** The current weather icon and temperature, in the top-right corner. */
function WeatherChip({ weather }: { weather: CurrentWeather }) {
  const info = describeWeatherCode(weather.code, weather.isDay)
  const temperature = `${Math.round(weather.temperature)}°`
  return (
    <div className="slide-weather" role="img" aria-label={`${temperature}, ${info.label}`}>
      <span aria-hidden>{info.icon}</span>
      <span aria-hidden>{temperature}</span>
    </div>
  )
}
