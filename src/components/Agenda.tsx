'use client'

import type { CalendarDay, CalendarEvent } from '@/lib/calendar'
import { getJson, usePolling } from './hooks'
import { CalendarIcon } from './icons'

const COLORS = ['#60a5fa', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#f87171']

const loadAgenda = () => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return getJson<{ days: CalendarDay[] }>(`/api/calendar?tz=${encodeURIComponent(tz)}`).then((r) => r.days)
}

function dayLabel(index: number, date: string): string {
  if (index === 0) return 'Today'
  if (index === 1) return 'Tomorrow'
  return new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'long' })
}

function timeLabel(event: CalendarEvent, day: string): string {
  if (event.allDay) return 'All day'
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const startsToday = new Date(event.start).toLocaleDateString('en-CA') === day
  return startsToday ? `${fmt(event.start)} – ${fmt(event.end)}` : `Until ${fmt(event.end)}`
}

export default function Agenda() {
  const { data: days, error } = usePolling(loadAgenda, 5 * 60 * 1000)

  if (!days) return <div className="agenda card muted">{error ?? 'Loading calendar…'}</div>

  return (
    <div className="agenda">
      {days.map((day, i) => (
        <section key={day.date} className="agenda-day card">
          <h2 className="card-title">
            <CalendarIcon className="card-icon" day={Number(day.date.slice(8, 10))} />
            {dayLabel(i, day.date)}
            <span className="muted">
              {new Date(`${day.date}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })}
            </span>
          </h2>
          {day.events.length === 0 ? (
            <p className="muted">Nothing scheduled</p>
          ) : (
            <ul>
              {day.events.map((event, j) => (
                <li key={`${event.start}-${event.title}-${j}`}>
                  <span className="event-dot" style={{ background: COLORS[event.calendarIndex % COLORS.length] }} />
                  <span className="event-time">{timeLabel(event, day.date)}</span>
                  <span className="event-title">
                    {event.title}
                    {event.location ? <span className="event-location">{event.location}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {error ? <div className="stale">Calendar may be out of date</div> : null}
    </div>
  )
}
