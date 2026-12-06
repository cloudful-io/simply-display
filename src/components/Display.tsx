'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClientConfig } from '@/lib/config'
import Slideshow from './Slideshow'
import Dashboard from './Dashboard'
import { useWakeLock } from './hooks'

type Mode = 'photos' | 'dashboard'

export default function Display({ config }: { config: ClientConfig }) {
  const [mode, setMode] = useState<Mode>('photos')
  const idleTimer = useRef<number | undefined>(undefined)
  const shownAt = useRef(0)
  useWakeLock()

  const showPhotos = useCallback(() => {
    window.clearTimeout(idleTimer.current)
    setMode('photos')
  }, [])

  const engage = useCallback(() => {
    setMode((current) => {
      if (current === 'photos') shownAt.current = Date.now()
      return 'dashboard'
    })
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setMode('photos'), config.idleSeconds * 1000)
  }, [config.idleSeconds])

  useEffect(() => {
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, engage, { passive: true }))
    return () => {
      events.forEach((e) => window.removeEventListener(e, engage))
      window.clearTimeout(idleTimer.current)
    }
  }, [engage])

  // Ignore the tap that woke the dashboard so it can't also press a button there.
  const requestPhotos = useCallback(() => {
    if (Date.now() - shownAt.current > 600) showPhotos()
  }, [showPhotos])

  return (
    <main className="display" data-mode={mode}>
      <Slideshow slideSeconds={config.slideSeconds} />
      <Dashboard config={config} visible={mode === 'dashboard'} onShowPhotos={requestPhotos} />
    </main>
  )
}
