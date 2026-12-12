'use client'

import { useEffect, useState } from 'react'

/** Current time, updated every `intervalMs`. */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

/** Poll an async loader; keeps the last good value when a refresh fails. `reconnect` comes from the failed response (see `getJson`). */
export function usePolling<T>(load: (() => Promise<T>) | null, intervalMs: number) {
  const [state, setState] = useState<{ data: T | null; error: string | null; reconnect: boolean }>({ data: null, error: null, reconnect: false })
  useEffect(() => {
    if (!load) return
    let cancelled = false
    const run = () =>
      load().then(
        (data) => !cancelled && setState({ data, error: null, reconnect: false }),
        (error: Error) =>
          !cancelled && setState((s) => ({ data: s.data, error: error.message, reconnect: error instanceof RequestError && error.reconnect })),
      )
    run()
    const id = window.setInterval(run, intervalMs)
    const onVisible = () => document.visibilityState === 'visible' && run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load, intervalMs])
  return state
}

/** Keep the screen on while the page is visible (where the Screen Wake Lock API exists). */
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        lock = await navigator.wakeLock.request('screen')
      } catch {
        // Denied (e.g. low battery); nothing to do.
      }
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      document.removeEventListener('visibilitychange', request)
      lock?.release().catch(() => {})
    }
  }, [])
}

/** A failed request, with the server's message. `reconnect`: the owner needs to reconnect Google (only ever sent to the owner). */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly reconnect = false,
  ) {
    super(message)
  }
}

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) {
    // A removed tablet (its cookie is cleared with this answer) goes back to pairing; `/` would now
    // be the public homepage.
    window.location.replace(new URL('/pair', window.location.href))
    throw new Error('Signed out')
  }
  if (!res.ok) throw new RequestError(body.error ?? `Request failed (${res.status})`, body.reconnect === true)
  return body as T
}

/** POSTs JSON to one of the app's own APIs. Errors as for getJson; a 401 goes back to pairing. */
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) {
    window.location.replace(new URL('/pair', window.location.href))
    throw new Error('Signed out')
  }
  if (!res.ok) throw new RequestError(data.error ?? `Request failed (${res.status})`, data.reconnect === true)
  return data as T
}
