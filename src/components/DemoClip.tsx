'use client'

import { useEffect, useRef } from 'react'

const CLIP = '/demo/simply-display.webm'
const POSTER = '/demo/simply-display-poster.jpg'

/**
 * The homepage's short demo clip: muted, looping and inline. It starts on its own unless the visitor
 * prefers reduced motion; then it waits for them to press play. Browsers that can't play WebM show the poster.
 */
export default function DemoClip() {
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const el = video.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // React doesn't always set the muted attribute, and browsers only autoplay muted video.
    el.muted = true
    el.play().catch(() => {}) // Autoplay refused: the poster and the play control remain.
  }, [])

  return (
    <video
      ref={video}
      className="home-video home-clip"
      poster={POSTER}
      muted
      loop
      playsInline
      controls
      preload="metadata"
      aria-label="A 20-second tour of Simply Display: the photo slideshow, the calendar and weather, choosing calendars, and pairing a tablet"
    >
      <source src={CLIP} type="video/webm" />
    </video>
  )
}
