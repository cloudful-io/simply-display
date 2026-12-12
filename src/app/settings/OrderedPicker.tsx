'use client'

import { useActionState, useState, type ReactNode } from 'react'
import type { CalendarSaveState } from './calendarActions'

/** With more choices than this, a filter box helps find the one to tick. */
const FILTER_FROM = 8

export interface PickerChoice {
  id: string
  name: string
  /** Shown after the name, such as "main calendar". */
  note?: string
}

interface Row extends PickerChoice {
  on: boolean
}

interface Props {
  choices: PickerChoice[]
  chosen: string[]
  max: number
  /** The form field each ticked id is sent as. */
  field: string
  /** "calendar", "list": for the filter and the hidden count. */
  noun: string
  intro: (count: number) => ReactNode
  listLabel: string
  saveLabel: string
  save: (state: CalendarSaveState, data: FormData) => Promise<CalendarSaveState>
  reconnect: () => Promise<void>
}

/**
 * The owner's Google calendars or task lists, to tick and put in order. The order goes to the server as the
 * order of the ticked checkboxes.
 */
export default function OrderedPicker({ choices, chosen, max, field, noun, intro, listLabel, saveLabel, save, reconnect }: Props) {
  const [rows, setRows] = useState<Row[]>(() => choices.map((c) => ({ ...c, on: chosen.includes(c.id) })))
  const [state, action, pending] = useActionState<CalendarSaveState, FormData>(save, { message: '', saved: false })
  const count = rows.filter((r) => r.on).length
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  // Chosen rows always show; the filter narrows the rest.
  const shown = (r: Row) => r.on || !query || r.name.toLowerCase().includes(query)
  const hiddenCount = rows.filter((r) => !shown(r)).length

  const toggle = (id: string) =>
    setRows((rs) => {
      const row = rs.find((r) => r.id === id)!
      if (!row.on && rs.filter((r) => r.on).length >= max) return rs
      // A newly ticked row goes after the ticked ones; an unticked one joins the rest.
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
      <p className="settings-help">{intro(count)}</p>
      {rows.length > FILTER_FROM ? (
        <input
          type="search"
          className="settings-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Find a ${noun}`}
          aria-label={`Find a ${noun}`}
        />
      ) : null}
      <ul className="settings-calendars" aria-label={listLabel}>
        {rows.map((r, i) => (
          <li
            key={r.id}
            className={[r.on ? 'is-on' : '', !r.on && i === count && count > 0 ? 'is-first-other' : ''].join(' ').trim() || undefined}
            hidden={!shown(r)}
          >
            <label>
              <input type="checkbox" name={field} value={r.id} checked={r.on} onChange={() => toggle(r.id)} disabled={!r.on && count >= max} />
              <span>
                {r.name}
                {r.note ? <span className="muted"> · {r.note}</span> : null}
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
          {hiddenCount} other {noun}
          {hiddenCount === 1 ? '' : 's'} hidden by the filter.
        </p>
      ) : null}
      <div className="settings-actions">
        <button type="submit" disabled={pending}>
          {pending ? 'Saving…' : saveLabel}
        </button>
        <p role="status" className={state.saved ? 'settings-saved' : 'settings-error'}>
          {state.message}
        </p>
      </div>
      {state.reconnect ? (
        <button type="submit" formAction={reconnect}>
          Reconnect Google
        </button>
      ) : null}
    </form>
  )
}
