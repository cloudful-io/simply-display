'use client'

import { useCallback, useRef, useState, type PointerEvent } from 'react'
import { MAX_DAY_OFFSET, type CalendarEvent, type CalendarView } from '@/lib/calendar'
import { addDays, dayKey } from '@/lib/dates'
import { getJson, usePolling } from './hooks'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'
import EventDetail, { calendarColor } from './EventDetail'
import MemberBadges, { memberColor } from './MemberBadges'
import type { MemberBadge } from '@/lib/family'

const PAGE_DAYS = 3
const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const loadAgenda = (offset: number) =>
  getJson<CalendarView>(`/api/calendar?tz=${encodeURIComponent(viewerTimeZone())}&offset=${offset}`).then((r) => ({
    offset,
    days: r.days,
    calendars: r.calendars,
    notice: r.notice,
  }))

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  return new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'long' })
}

const shortDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })

function timeLabel(event: CalendarEvent, day: string): string {
  if (event.allDay) return 'All day'
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const startsToday = new Date(event.start).toLocaleDateString('en-CA') === day
  return startsToday ? `${fmt(event.start)} – ${fmt(event.end)}` : `Until ${fmt(event.end)}`
}

interface Props {
  /** Changes each time the display goes back to photos; a detail opened earlier stays closed. */
  session: number
  /** True for the tap that woke the dashboard, which must not also open an event. */
  isWakingTap: () => boolean
  /** The household's family members, for badges on tagged events. */
  members: MemberBadge[]
}

export default function Agenda({ session, isWakingTap, members }: Props) {
  // Like the pop-ups, browsing resets to today when the display goes back to photos.
  const [nav, setNav] = useState({ offset: 0, session })
  const offset = nav.session === session ? nav.offset : 0
  const go = (next: number) => setNav({ offset: Math.max(0, Math.min(MAX_DAY_OFFSET, next)), session })
  const canGoBack = offset > 0
  const canGoForward = offset + PAGE_DAYS <= MAX_DAY_OFFSET

  const load = useCallback(() => loadAgenda(offset), [offset])
  const { data, error, reconnect } = usePolling(load, 5 * 60 * 1000)
  const loadingOther = data !== null && data.offset !== offset

  const [selected, setSelected] = useState<{ event: CalendarEvent; session: number } | null>(null)
  const open = selected?.session === session ? selected.event : null

  // Swipe left/right to change days. A swipe must not also open the event it started on.
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const swipedAt = useRef(0)
  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    swipedAt.current = Date.now()
    if (dx < 0 && canGoForward) go(offset + PAGE_DAYS)
    else if (dx > 0 && canGoBack) go(offset - PAGE_DAYS)
  }

  const today = dayKey(new Date(), viewerTimeZone())
  const firstDay = addDays(today, offset)
  const rangeLabel = offset === 0 ? 'Next 3 days' : `${shortDate(firstDay)} – ${shortDate(addDays(firstDay, PAGE_DAYS - 1))}`

  const navBar = (
    <div className="agenda-nav">
      <button
        type="button"
        className="icon-button"
        aria-label="Previous days"
        title="Previous days"
        disabled={!canGoBack}
        onClick={() => go(offset - PAGE_DAYS)}
      >
        <ChevronLeftIcon />
      </button>
      <span className="agenda-range" aria-live="polite">
        {rangeLabel}
      </span>
      <button
        type="button"
        className="icon-button"
        aria-label="Next days"
        title="Next days"
        disabled={!canGoForward}
        onClick={() => go(offset + PAGE_DAYS)}
      >
        <ChevronRightIcon />
      </button>
      {canGoBack ? (
        <button type="button" className="chip" onClick={() => go(0)}>
          Today
        </button>
      ) : null}
    </div>
  )

  // Only ever sent to the owner: a tablet just keeps its last good calendar.
  const reconnectLink = reconnect ? (
    <>
      {' · '}
      <a href="/settings#calendars">Reconnect Google</a>
    </>
  ) : null

  if (!data) {
    return (
      <div className="agenda">
        {navBar}
        <div className="card muted">
          {error ?? 'Loading calendar…'}
          {reconnect ? (
            <>
              {' '}
              <a href="/settings#calendars">Reconnect Google</a>
            </>
          ) : null}
        </div>
      </div>
    )
  }
  if (data.notice === 'no-calendars') {
    return (
      <div className="agenda">
        <div className="card muted">
          No calendars selected. Choose them in Settings, on your phone or computer.
        </div>
      </div>
    )
  }
  const days = data.days
  const calendars = data.calendars
  // With one calendar there's nothing to tell apart; still say so if it failed.
  const legend =
    calendars.length > 1 ? (
      <ul className="calendar-legend" aria-label="Calendars">
        {calendars.map((c) => (
          <li key={c.index} className={c.ok ? undefined : 'is-failed'}>
            <span className="event-dot" style={c.ok ? { background: calendarColor(c.index) } : undefined} />
            {c.name}
            {c.ok ? null : <span className="calendar-failed"> · didn’t load</span>}
          </li>
        ))}
      </ul>
    ) : null
  const memberLegend =
    members.length > 0 ? (
      <ul className="calendar-legend member-legend" aria-label="Family members">
        {members.map((m, i) => (
          <li key={m.name}>
            <span className="member-badge" style={{ background: memberColor(i) }} aria-hidden>
              {m.label}
            </span>
            {m.name}
          </li>
        ))}
      </ul>
    ) : null

  return (
    <div className="agenda" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (swipe.current = null)}>
      {navBar}
      {memberLegend}
      {legend}
      {loadingOther && error ? <div className="stale">Couldn’t load those days. Showing {shortDate(days[0].date)} onward.</div> : null}
      <div className={loadingOther ? 'agenda-days is-loading' : 'agenda-days'}>
        {days.map((day) => (
          <section key={day.date} className="agenda-day card">
            <h2 className="card-title">
              <CalendarIcon className="card-icon" day={Number(day.date.slice(8, 10))} />
              {dayLabel(day.date, today)}
              <span className="muted">{shortDate(day.date)}</span>
            </h2>
            {day.events.length === 0 ? (
              <p className="muted">Nothing scheduled</p>
            ) : (
              <ul>
                {day.events.map((event, j) => (
                  <li key={`${event.start}-${event.title}-${j}`}>
                    <button
                      type="button"
                      className="event-row"
                      onClick={() => {
                        if (!isWakingTap() && Date.now() - swipedAt.current > 400) setSelected({ event, session })
                      }}
                    >
                      <span className="event-dot" style={{ background: calendarColor(event.calendarIndex) }} />
                      <span className="event-time">{timeLabel(event, day.date)}</span>
                      <span className="event-title">
                        <MemberBadges indexes={event.members} members={members} />
                        {event.title}
                        {event.location ? <span className="event-location">{event.location}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {error && !loadingOther ? (
        <div className="stale">
          Calendar may be out of date
          {reconnectLink}
        </div>
      ) : null}
      {open ? <EventDetail event={open} members={members} onClose={() => setSelected(null)} /> : null}
    </div>
  )
}
