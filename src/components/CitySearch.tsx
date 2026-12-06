'use client'

import { useEffect, useRef, useState } from 'react'
import { searchCities, type CitySearchResult } from '@/lib/weather'
import { SearchIcon } from './icons'

interface Props {
  onSelect: (city: CitySearchResult) => void
  onClose: () => void
}

type Status = 'idle' | 'loading' | 'done' | 'error'

export default function CitySearch({ onSelect, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CitySearchResult[]>([])
  const [status, setStatus] = useState<Status>('idle')
  const timer = useRef<number | undefined>(undefined)
  const inFlight = useRef<AbortController | null>(null)

  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  // Runs once: the parent re-renders every second (clock), so this must not depend on onClose.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer.current)
      inFlight.current?.abort()
    }
  }, [])

  const runSearch = (text: string) => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    setStatus('loading')
    searchCities(text, controller.signal).then(
      (found) => {
        if (controller.signal.aborted) return
        setResults(found)
        setStatus('done')
      },
      () => {
        if (!controller.signal.aborted) setStatus('error')
      },
    )
  }

  const onChange = (text: string) => {
    setQuery(text)
    window.clearTimeout(timer.current)
    if (text.trim().length < 2) {
      inFlight.current?.abort()
      setResults([])
      setStatus('idle')
      return
    }
    timer.current = window.setTimeout(() => runSearch(text), 300)
  }

  return (
    <div className="city-search-backdrop" onClick={onClose}>
      <div className="city-search" role="dialog" aria-label="Search weather for a city" onClick={(e) => e.stopPropagation()}>
        <form
          className="city-search-field"
          onSubmit={(e) => {
            e.preventDefault()
            if (results[0]) onSelect(results[0])
            else if (query.trim().length >= 2) runSearch(query)
          }}
        >
          <SearchIcon />
          <input
            type="search"
            value={query}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Search for a city"
            aria-label="City name"
            autoFocus
            autoComplete="off"
            enterKeyHint="search"
          />
          <button type="button" className="chip" onClick={onClose}>
            Cancel
          </button>
        </form>
        {status === 'loading' && results.length === 0 ? <p className="muted city-search-note">Searching…</p> : null}
        {status === 'error' ? <p className="muted city-search-note">Search isn’t available right now.</p> : null}
        {status === 'done' && results.length === 0 ? <p className="muted city-search-note">No places found.</p> : null}
        {results.length > 0 ? (
          <ul className="city-search-results">
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onSelect(r)}>
                  <span>{r.name}</span>
                  {r.detail ? <span className="muted">{r.detail}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
