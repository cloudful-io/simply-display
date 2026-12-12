'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { approvalUrl, PAIRING_POLL_MS } from '@/lib/pairing'
import QrCode from './QrCode'

/** The code as shown, when it expires (ms), and this site's address for the QR code. */
type Pairing = { code: string; expiresAt: number; origin: string }

const RETRY_MS = 5000

/** After a 429, how long the server asked us to wait (at least the usual retry). */
function waitFor(response: Response): number {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isFinite(seconds) && seconds > 0 ? Math.max(seconds * 1000, RETRY_MS) : RETRY_MS
}

/**
 * Shows a pairing code and its QR code, asks whether it was approved every few seconds, and gets a
 * new code when it expires. Once approved it opens the display.
 */
export default function PairingScreen() {
  const [pairing, setPairing] = useState<Pairing | null>(null)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = (fn: () => void, ms: number) => {
      if (!stopped) timer = setTimeout(fn, ms)
    }

    async function fresh() {
      try {
        const response = await fetch('/api/pair/start', { method: 'POST', cache: 'no-store' })
        if (response.status === 429) return later(fresh, waitFor(response))
        if (!response.ok) throw new Error(`start ${response.status}`)
        const data: { code: string; expiresAt: string } = await response.json()
        if (stopped) return
        const next = { code: data.code, expiresAt: Date.parse(data.expiresAt), origin: window.location.origin }
        setPairing(next)
        setOffline(false)
        later(() => check(next), PAIRING_POLL_MS)
      } catch {
        if (stopped) return
        setOffline(true)
        later(fresh, RETRY_MS)
      }
    }

    async function check(current: Pairing) {
      if (Date.now() >= current.expiresAt) return fresh()
      try {
        const response = await fetch('/api/pair/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: current.code }),
          cache: 'no-store',
        })
        if (response.status === 429) return later(() => check(current), waitFor(response))
        if (!response.ok) throw new Error(`status ${response.status}`)
        const { status }: { status: 'waiting' | 'approved' | 'expired' } = await response.json()
        if (stopped) return
        setOffline(false)
        if (status === 'approved') return window.location.replace('/')
        if (status === 'expired') return fresh()
        later(() => check(current), PAIRING_POLL_MS)
      } catch {
        if (stopped) return
        setOffline(true)
        later(() => check(current), RETRY_MS)
      }
    }

    fresh()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  return (
    <main className="pair">
      <section>
        <h1>Pair this tablet</h1>
        {pairing ? (
          <>
            <p>
              On your phone, scan the code or open <strong>{pairing.origin.replace(/^https?:\/\//, '')}/pair/approve</strong> and enter:
            </p>
            <p className="pair-code" aria-live="polite">
              {pairing.code}
            </p>
            <QrCode text={approvalUrl(pairing.origin, pairing.code.replace('-', ''))} label="QR code to approve this tablet" />
            <p className="pair-note">The code changes every 10 minutes. This screen switches to the display once you approve it.</p>
          </>
        ) : (
          <p>{offline ? 'Can’t reach the server. Trying again…' : 'Getting a code…'}</p>
        )}
        {pairing && offline ? <p className="pair-note">Can’t reach the server. Trying again…</p> : null}
        <p className="pair-note">
          Keeping this tablet as a display? Add Simply Display to the home screen first, then pair from its icon.{' '}
          <Link href="/tablet-setup">Tablet setup</Link>
        </p>
        <p className="pair-note">
          Setting up Simply Display? <Link href="/signin">Sign in as the owner</Link>
        </p>
      </section>
    </main>
  )
}
