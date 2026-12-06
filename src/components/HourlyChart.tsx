'use client'

import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { extremes, hourLabel, hourTickLabel, niceScale } from '@/lib/chart'
import { describeWeatherCode, type HourlyPoint } from '@/lib/weather'

export type HourlyView = 'temperature' | 'precipitation' | 'wind'

// Chart geometry in viewBox units; the SVG scales to its container.
const W = 720
const H = 300
const M = { top: 44, right: 20, bottom: 30, left: 48 }
const PW = W - M.left - M.right
const PH = H - M.top - M.bottom

interface Props {
  view: HourlyView
  /** The hours to draw (one page). */
  hours: HourlyPoint[]
  /** Every hour across all pages, so the y-axis stays the same while paging. */
  domainHours: HourlyPoint[]
  /** Whether the first hour drawn is the current hour ("Now"). */
  startsNow: boolean
  windUnit: string
  precipUnit: string
}

interface Series {
  name: string
  color: string
  values: number[]
  format: (v: number) => string
}

function seriesFor(view: HourlyView, hours: HourlyPoint[], windUnit: string, precipUnit: string): Series[] {
  if (view === 'temperature') {
    return [{ name: 'Temperature', color: 'var(--series-1)', values: hours.map((h) => h.temperature), format: (v) => `${Math.round(v)}°` }]
  }
  if (view === 'precipitation') {
    const digits = precipUnit === 'in' ? 2 : 1
    return [
      { name: 'Chance', color: 'var(--series-1)', values: hours.map((h) => h.precipChance), format: (v) => `${Math.round(v)}%` },
      { name: 'Amount', color: 'transparent', values: hours.map((h) => h.precipAmount), format: (v) => `${v.toFixed(digits)} ${precipUnit}` },
    ]
  }
  return [
    { name: 'Wind', color: 'var(--series-1)', values: hours.map((h) => h.wind), format: (v) => `${Math.round(v)} ${windUnit}` },
    { name: 'Gusts', color: 'var(--series-2)', values: hours.map((h) => h.gusts), format: (v) => `${Math.round(v)} ${windUnit}` },
  ]
}

export default function HourlyChart({ view, hours, domainHours, startsNow, windUnit, precipUnit }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const titleId = useId()
  if (hours.length === 0) return <p className="muted">Hourly forecast isn’t available.</p>

  const series = seriesFor(view, hours, windUnit, precipUnit)
  const plotted = view === 'precipitation' ? series.slice(0, 1) : series
  const domain = seriesFor(view, domainHours, windUnit, precipUnit).slice(0, plotted.length)
  const scale =
    view === 'precipitation'
      ? { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] }
      : niceScale(
          Math.min(...domain.flatMap((s) => s.values), view === 'wind' ? 0 : Infinity),
          Math.max(...domain.flatMap((s) => s.values)),
        )
  const slot = PW / hours.length
  const x = (i: number) => M.left + slot * (i + 0.5)
  const y = (v: number) => M.top + PH - ((v - scale.min) / (scale.max - scale.min)) * PH
  const baseline = M.top + PH

  const indexAt = (clientX: number, target: SVGRectElement) => {
    const box = target.getBoundingClientRect()
    const rel = ((clientX - box.left) / box.width) * PW
    return Math.max(0, Math.min(hours.length - 1, Math.floor(rel / slot)))
  }
  const onPointer = (e: PointerEvent<SVGRectElement>) => setActive(indexAt(e.clientX, e.currentTarget))
  const onKey = (e: KeyboardEvent<SVGRectElement>) => {
    if (e.key === 'ArrowRight') setActive((a) => Math.min(hours.length - 1, (a ?? -1) + 1))
    else if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? 1) - 1))
    else return
    e.preventDefault()
  }

  const linePath = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const main = plotted[plotted.length - 1]
  const { maxIndex, minIndex } = extremes(main.values)
  const barWidth = Math.min(24, slot - 2)
  // Ticks sit on the clock's 3-hour marks (so midnight gets the weekday), plus the first hour;
  // a mark within two hours of the first is skipped so labels don't collide.
  const isTick = (time: string, i: number) => i === 0 || (Number(time.slice(11, 13)) % 3 === 0 && i >= 2)

  return (
    <figure className="hourly-chart" aria-labelledby={titleId}>
      <figcaption id={titleId} className="sr-only">
        {view === 'temperature' ? 'Temperature' : view === 'precipitation' ? 'Chance of precipitation' : 'Wind speed and gusts'} for
        the next 24 hours. Use left and right arrow keys to read each hour, or switch to the table.
      </figcaption>
      {view === 'wind' ? (
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="chart-frame">
        <svg viewBox={`0 0 ${W} ${H}`} role="presentation">
          {scale.ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
              <text className="chart-tick" x={M.left - 10} y={y(t)} dy="0.35em" textAnchor="end">
                {view === 'precipitation' ? `${t}%` : `${t}${view === 'temperature' ? '°' : ''}`}
              </text>
            </g>
          ))}
          <line className="chart-axis" x1={M.left} x2={W - M.right} y1={baseline} y2={baseline} />
          {hours.map((h, i) =>
            isTick(h.time, i) ? (
              <text key={h.time} className="chart-tick" x={x(i)} y={H - 8} textAnchor="middle">
                {hourTickLabel(h.time, startsNow && i === 0)}
              </text>
            ) : null,
          )}

          {view === 'temperature'
            ? hours.map((h, i) =>
                isTick(h.time, i) ? (
                  <text key={`icon-${h.time}`} x={x(i)} y={22} textAnchor="middle" fontSize="20">
                    {describeWeatherCode(h.code, h.isDay).icon}
                  </text>
                ) : null,
              )
            : null}

          {view === 'precipitation'
            ? main.values.map((v, i) => {
                if (v <= 0) return null
                const top = y(v)
                const h = baseline - top
                const r = Math.min(4, h, barWidth / 2)
                const x0 = x(i) - barWidth / 2
                const x1 = x0 + barWidth
                return (
                  <path
                    key={i}
                    className={active === i ? 'chart-bar is-active' : 'chart-bar'}
                    d={`M${x0},${baseline}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x1 - r}Q${x1},${top} ${x1},${top + r}V${baseline}Z`}
                    fill="var(--series-1)"
                  />
                )
              })
            : plotted.map((s) => (
                <g key={s.name}>
                  {view === 'temperature' ? (
                    <path d={`${linePath(s.values)}L${x(hours.length - 1)},${baseline}L${x(0)},${baseline}Z`} fill={s.color} opacity={0.1} />
                  ) : null}
                  <path d={linePath(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                </g>
              ))}

          {/* Selective direct labels: the extremes of the main series only. */}
          {(view === 'precipitation' ? (main.values[maxIndex] > 0 ? [maxIndex] : []) : view === 'wind' ? [maxIndex] : [maxIndex, minIndex])
            .filter((idx, n, all) => all.indexOf(idx) === n)
            .map((idx) => {
              const v = main.values[idx]
              // The low sits under its point when there's room above the axis; otherwise above it.
              const below = view === 'temperature' && idx === minIndex && idx !== maxIndex && y(v) + 24 < baseline
              return (
                <g key={`label-${idx}`}>
                  {view !== 'precipitation' ? <circle className="chart-dot" cx={x(idx)} cy={y(v)} r={4} fill={main.color} /> : null}
                  <text className="chart-label" x={x(idx)} y={y(v) + (below ? 20 : -10)} textAnchor="middle">
                    {main.format(v)}
                  </text>
                </g>
              )
            })}

          {active !== null ? (
            <g pointerEvents="none">
              <line className="chart-crosshair" x1={x(active)} x2={x(active)} y1={M.top} y2={baseline} />
              {view !== 'precipitation'
                ? plotted.map((s) => <circle key={s.name} className="chart-dot" cx={x(active)} cy={y(s.values[active])} r={4} fill={s.color} />)
                : null}
            </g>
          ) : null}

          <rect
            className="chart-hit"
            x={M.left}
            y={M.top}
            width={PW}
            height={PH + M.bottom}
            tabIndex={0}
            aria-label="Hourly values"
            onPointerDown={onPointer}
            onPointerMove={onPointer}
            onKeyDown={onKey}
            onFocus={() => setActive((a) => a ?? 0)}
          />
        </svg>
        {active !== null ? (
          <Tooltip hour={hours[active]} series={series} index={active} isNow={startsNow && active === 0} left={(x(active) / W) * 100} />
        ) : null}
      </div>
    </figure>
  )
}

function Tooltip({ hour, series, index, isNow, left }: { hour: HourlyPoint; series: Series[]; index: number; isNow: boolean; left: number }) {
  const info = describeWeatherCode(hour.code, hour.isDay)
  const side = left > 60 ? 'right' : 'left'
  return (
    <div className="chart-tooltip" style={side === 'left' ? { left: `calc(${left}% + 12px)` } : { right: `calc(${100 - left}% + 12px)` }}>
      <div className="muted">
        {isNow ? 'Now' : `${hourLabel(hour.time)}`} · {info.icon} {info.label}
      </div>
      {series.map((s) => (
        <div key={s.name} className="chart-tooltip-row">
          {s.color !== 'transparent' ? <i style={{ background: s.color }} /> : <i />}
          <strong>{s.format(s.values[index])}</strong>
          <span className="muted">{s.name}</span>
        </div>
      ))}
    </div>
  )
}
