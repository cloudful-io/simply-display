'use client'

import { useActionState, useState } from 'react'
import { MAX_CALENDARS } from '@/lib/calendarChoice'
import type { GoogleCalendarChoice } from '@/lib/googleCalendar'
import { connectCalendars, saveCalendars, type CalendarSaveState } from './calendarActions'

/** With more calendars than this, a filter box helps find the one to tick. */
const FILTER_FROM = 8

interface Row extends GoogleCalendarChoice {
  on: boolean
}

/**
 * The owner's Google calendars, to tick and put in order. The ticked ones are shown in the legend
 * in this order, which also sets their colours. The order goes to the server as the order of the
 * ticked checkboxes.
 */
export default function CalendarPicker({ choices, chosen }: { choices: GoogleCalendarChoice[]; chosen: string[] }) {
  const [rows, setRows] = useState<Row[]>(() => choices.map((c) => ({ ...c, on: chosen.includes(c.id) })))
  const [state, action, pending] = useActionState<CalendarSaveState, FormData>(saveCalendars, { message: '', saved: false })
  const count = rows.filter((r) => r.on).length
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  // Chosen calendars always show; the filter narrows the rest.
  const shown = (r: Row) => r.on || !query || r.name.toLowerCase().includes(query)
  const hiddenCount = rows.filter((r) => !shown(r)).length

  const toggle = (id: string) =>
    setRows((rs) => {
      const row = rs.find((r) => r.id === id)!
      if (!row.on && rs.filter((r) => r.on).length >= MAX_CALENDARS) return rs
      // A newly ticked calendar goes after the ticked ones; an unticked one joins the rest.
      const others = rs.filter((r) => r.id !== id)
      const ticked = others.filter((r) => r.on)
      const rest = others.filter((r) => !r.on)
      return row.on ? [...ticked, { ...row, on: false }, ...rest] : [...ticked, { ...row, on: true }, ...rest]
    })
  const move = (index: number, by: -1 | 1) =>
    setRows((rs) => {
      const next = [...rs]
      ;[next[index], next[index + by]] = [next[index + by], next[index]]
      return next
    })

  return (
    <form action={action}>
      <p className="settings-help">
        Tick up to {MAX_CALENDARS} calendars to show; {count} chosen. They appear in the legend in this order, which also sets their
        colours.
      </p>
      {rows.length > FILTER_FROM ? (
        <input
          type="search"
          className="settings-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Find a calendar"
          aria-label="Find a calendar"
        />
      ) : null}
      <ul className="settings-calendars" aria-label="Your Google calendars">
        {rows.map((r, i) => (
          <li
            key={r.id}
            className={[r.on ? 'is-on' : '', !r.on && i === count && count > 0 ? 'is-first-other' : ''].join(' ').trim() || undefined}
            hidden={!shown(r)}
          >
            <label>
              <input
                type="checkbox"
                name="calendar"
                value={r.id}
                checked={r.on}
                onChange={() => toggle(r.id)}
                disabled={!r.on && count >= MAX_CALENDARS}
              />
              <span>
                {r.name}
                {r.primary ? <span className="muted"> · main calendar</span> : null}
              </span>
            </label>
            {r.on ? (
              <span className="settings-order">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${r.name} up`} title="Move up">
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i + 1 >= count}
                  aria-label={`Move ${r.name} down`}
                  title="Move down"
                >
                  ↓
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {hiddenCount ? (
        <p className="settings-help">
          {hiddenCount} other calendar{hiddenCount === 1 ? '' : 's'} hidden by the filter.
        </p>
      ) : null}
      <div className="settings-actions">
        <button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save calendars'}
        </button>
        <p role="status" className={state.saved ? 'settings-saved' : 'settings-error'}>
          {state.message}
        </p>
      </div>
      {state.reconnect ? (
        <button type="submit" formAction={connectCalendars}>
          Reconnect Google
        </button>
      ) : null}
    </form>
  )
}
