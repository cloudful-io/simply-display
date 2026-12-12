'use client'

import { useEffect, useRef, useState } from 'react'
import { hourLabel, pageTitle, weekdayLabel } from '@/lib/chart'
import { compassPoint, describeWeatherCode, PAGE_HOURS, type HourlyPoint } from '@/lib/weather'
import HourlyChart, { type HourlyView } from './HourlyChart'
import { ChartIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, DropletIcon, TableIcon, ThermometerIcon, WindIcon } from './icons'

interface Props {
  place: string
  hours: HourlyPoint[]
  /** The page to open on: 0 starts now; a day on the weather card opens that day's page. */
  initialPage?: number
  windUnit: string
  precipUnit: string
  onClose: () => void
}

const VIEWS: { id: HourlyView; label: string; Icon: typeof ThermometerIcon }[] = [
  { id: 'temperature', label: 'Temperature', Icon: ThermometerIcon },
  { id: 'precipitation', label: 'Precipitation', Icon: DropletIcon },
  { id: 'wind', label: 'Wind', Icon: WindIcon },
]

export default function HourlyDetail({ place, hours, initialPage = 0, windUnit, precipUnit, onClose }: Props) {
  const [view, setView] = useState<HourlyView>('temperature')
  const [table, setTable] = useState(false)
  const pageCount = Math.max(1, Math.ceil(hours.length / PAGE_HOURS))
  const [page, setPage] = useState(() => Math.max(0, Math.min(pageCount - 1, initialPage)))
  const pageHours = hours.slice(page * PAGE_HOURS, (page + 1) * PAGE_HOURS)
  const title = pageTitle(pageHours, page)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  // Runs once: the parent re-renders every second (clock), so this must not depend on onClose.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const dryDay = view === 'precipitation' && pageHours.every((h) => h.precipChance === 0)
  const digits = precipUnit === 'in' ? 2 : 1

  return (
    <div className="overlay-backdrop" onClick={onClose}>
      <div className="hourly" role="dialog" aria-label={`Hourly weather${place ? ` in ${place}` : ''}`} onClick={(e) => e.stopPropagation()}>
        <header className="hourly-header">
          <div className="hourly-pager">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous 24 hours"
              title="Previous 24 hours"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeftIcon />
            </button>
            <div className="hourly-title">
              <h2 aria-live="polite">{title}</h2>
              {place ? <p className="muted">{place}</p> : null}
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Next 24 hours"
              title="Next 24 hours"
              disabled={page >= pageCount - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRightIcon />
            </button>
          </div>
          <button type="button" className="icon-button" aria-label="Close" title="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div className="hourly-controls">
          {table ? (
            <span className="muted">All values</span>
          ) : (
            <div className="segmented" role="tablist" aria-label="Detail">
              {VIEWS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={view === id}
                  aria-label={label}
                  title={label}
                  onClick={() => setView(id)}
                >
                  <Icon />
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label={table ? 'Show chart' : 'Show table'}
            title={table ? 'Show chart' : 'Show table'}
            onClick={() => setTable((t) => !t)}
          >
            {table ? <ChartIcon /> : <TableIcon />}
          </button>
        </div>
        {dryDay && !table ? <p className="muted hourly-note">No precipitation expected in these 24 hours.</p> : null}
        {table ? (
          <div className="hourly-table-wrap">
            <table className="hourly-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Conditions</th>
                  <th>Temp</th>
                  <th>Precip.</th>
                  <th>Amount</th>
                  <th>Wind</th>
                  <th>Gusts</th>
                </tr>
              </thead>
              <tbody>
                {pageHours.map((h, i) => {
                  const info = describeWeatherCode(h.code, h.isDay)
                  return (
                    <tr key={h.time}>
                      <td>{page === 0 && i === 0 ? 'Now' : `${weekdayLabel(h.time)} ${hourLabel(h.time)}`}</td>
                      <td>
                        {info.icon} {info.label}
                      </td>
                      <td>{Math.round(h.temperature)}°</td>
                      <td>{Math.round(h.precipChance)}%</td>
                      <td>
                        {h.precipAmount.toFixed(digits)} {precipUnit}
                      </td>
                      <td>
                        {Math.round(h.wind)} {windUnit} {compassPoint(h.windDirection)}
                      </td>
                      <td>
                        {Math.round(h.gusts)} {windUnit}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <HourlyChart
            key={`${view}-${page}`}
            view={view}
            hours={pageHours}
            domainHours={hours}
            startsNow={page === 0}
            windUnit={windUnit}
            precipUnit={precipUnit}
          />
        )}
      </div>
    </div>
  )
}
