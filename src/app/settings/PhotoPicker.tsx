'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { MAX_PHOTOS } from '@/lib/photoChoice'
import type { PhotoThumb } from '@/lib/photoSettings'
import { connectPhotos, importPicked, startPicking } from './photoActions'

/** Give up waiting for a pick after this long (Google's sessions last about as long). */
const PICK_TIMEOUT_MS = 30 * 60 * 1000

type State =
  | { step: 'idle'; message?: string; ok?: boolean; reconnect?: boolean }
  | { step: 'picking' }
  | { step: 'copying'; ready: number; total: number; replace: boolean }

/**
 * Picks photos in Google's Picker (in a new tab or window), then copies them step by step, showing
 * progress and the photos as they arrive. The Picker's window is opened straight from the click, so
 * pop-up blockers allow it.
 */
export default function PhotoPicker({ photos }: { photos: PhotoThumb[] }) {
  const count = photos.length
  const router = useRouter()
  const [state, setState] = useState<State>({ step: 'idle' })
  const stop = useRef(false)
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  // Leaving mid-copy stops it (photos already copied are kept): ask first.
  const copying = state.step === 'copying'
  useEffect(() => {
    if (!copying) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [copying])

  async function pick(replace: boolean) {
    const picker = window.open('', '_blank')
    setState({ step: 'picking' })
    const started = await startPicking(replace)
    if ('error' in started) {
      picker?.close()
      setState({ step: 'idle', message: started.error, reconnect: started.reconnect })
      return
    }
    if (picker) picker.location.href = started.pickerUri
    else window.location.assign(started.pickerUri)

    stop.current = false
    const deadline = Date.now() + PICK_TIMEOUT_MS
    let failed: string[] = []
    // Until the pick is in, steps only check on it (and say how many photos there are to copy).
    let copy = false
    while (!stop.current) {
      const result = await importPicked(started.sessionId, replace, failed, copy)
      if ('error' in result) {
        setState({ step: 'idle', message: result.error, reconnect: result.reconnect })
        return
      }
      if (result.status === 'done') {
        if (result.kept) {
          setState({ step: 'idle', message: 'None of the picked items could be added, so your photos were kept as they were. Pick photos, not videos.' })
          return
        }
        const notes = [
          result.skipped ? `${result.skipped} skipped (not photos)` : '',
          result.failed.length ? `${result.failed.length} couldn’t be copied` : '',
          result.overLimit ? `${result.overLimit} left out (at most ${MAX_PHOTOS})` : '',
        ].filter(Boolean)
        setState({
          step: 'idle',
          ok: true,
          message: `Done: ${result.count} photo${result.count === 1 ? '' : 's'} on the display${notes.length ? ` (${notes.join('; ')})` : ''}. Tablets pick them up within an hour, or when reloaded.`,
        })
        router.refresh()
        return
      }
      if (result.status === 'copying') {
        failed = result.failed
        setState({ step: 'copying', ready: result.ready, total: result.total, replace })
        // New photos appear below as they're copied (when replacing, the old ones go at the end).
        if (copy && !replace) router.refresh()
        copy = true
        continue
      }
      // Still picking: check again after Google's suggested interval.
      if (Date.now() > deadline) {
        setState({ step: 'idle', message: 'Stopped waiting for the pick. Start again when you’re ready.' })
        return
      }
      await new Promise((r) => setTimeout(r, started.pollMs))
    }
  }

  const busy = state.step !== 'idle'
  return (
    <div className="settings-photos">
      <p className="settings-help">
        {count
          ? `${count} photo${count === 1 ? '' : 's'} on the display.`
          : 'No photos yet: the slideshow shows the clock on a plain background.'}{' '}
        Pick photos in Google Photos; the display keeps its own copies, so later changes in Google Photos don’t reach it. Up to {MAX_PHOTOS}.
      </p>
      <div className="settings-row">
        <button type="button" onClick={() => pick(false)} disabled={busy || count >= MAX_PHOTOS}>
          Add photos
        </button>
        {count ? (
          <button type="button" onClick={() => pick(true)} disabled={busy}>
            Replace photos
          </button>
        ) : null}
      </div>
      <div role="status" className={state.step === 'idle' && state.message && !state.ok ? 'settings-error' : 'settings-saved'}>
        {state.step === 'picking' ? (
          <p className="settings-photos-progress">
            <span className="settings-spinner" aria-hidden="true" />
            Waiting for your pick: choose photos in the Google Photos tab, then Done.
          </p>
        ) : state.step === 'copying' ? (
          <>
            <p className="settings-photos-progress">
              <span className="settings-spinner" aria-hidden="true" />
              Copying {state.total} photo{state.total === 1 ? '' : 's'}: {state.ready} done. Keep this page open until it finishes
              {state.replace ? '; your old photos are removed then' : ''}.
            </p>
            <progress value={state.ready} max={state.total} aria-label="Photos copied" />
          </>
        ) : (
          state.message ?? ''
        )}
      </div>
      {state.step === 'idle' && state.reconnect ? (
        <form action={connectPhotos}>
          <button type="submit">Reconnect Google Photos</button>
        </form>
      ) : null}
      {count ? (
        <ul className="settings-photo-grid" aria-label="Photos on the display">
          {photos.map((photo) => (
            <li key={photo.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the household's own copies, served privately */}
              <img src={photo.url} alt="" width={96} height={96} loading="lazy" decoding="async" />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
