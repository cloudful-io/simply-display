'use client'

import { useEffect, useRef, useState } from 'react'
import type { Photo } from '@/lib/photos'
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

function sizedUrl(photo: Photo): string {
  if (photo.sized) return photo.url
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.min(Math.round(window.innerWidth * dpr), 2560)
  const h = Math.min(Math.round(window.innerHeight * dpr), 2560)
  return `${photo.url}=w${w}-h${h}`
}

interface Layer {
  key: number
  url: string
}

export default function Slideshow({ slideSeconds }: { slideSeconds: number }) {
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
      const url = sizedUrl(queue.current.shift()!)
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
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized Google Photos URLs or the household's own copies */}
          <img className="slide-backdrop" src={layer.url} alt="" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="slide-photo" src={layer.url} alt="" />
        </div>
      ))}
      {layers.length === 0 && error ? <p className="slideshow-error">Photos unavailable: {error}</p> : null}
      <div className="slide-clock">
        <span className="slide-time">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
        <span className="slide-date">{now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
      </div>
    </section>
  )
}
