'use client'

import { useActionState } from 'react'
import { MAX_DEVICE_NAME } from '@/lib/devices'
import { removeTablet, renameTablet, type RenameState } from './actions'

/** A date in the owner's own time zone (the server doesn't know it). */
function LocalDate({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
    </time>
  )
}

export default function DeviceItem({ id, name, pairedAt, lastSeenAt }: { id: string; name: string; pairedAt: string; lastSeenAt: string | null }) {
  const [state, rename, pending] = useActionState<RenameState, FormData>(renameTablet, { name })
  const errorId = `rename-${id}-error`

  return (
    <li className="device">
      <form action={rename} className="device-rename" noValidate>
        <input type="hidden" name="id" value={id} />
        <input
          name="name"
          defaultValue={state.name}
          key={state.name}
          maxLength={MAX_DEVICE_NAME}
          aria-label={`Name of ${name}`}
          autoComplete="off"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? errorId : undefined}
        />
        <button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Rename'}
        </button>
      </form>
      {state.error ? (
        <p id={errorId} className="settings-error" role="alert">
          {state.error}
        </p>
      ) : state.saved ? (
        <p className="settings-saved" role="status">
          Renamed.
        </p>
      ) : null}
      <p className="device-dates">
        Paired <LocalDate iso={pairedAt} /> · Last seen {lastSeenAt ? <LocalDate iso={lastSeenAt} /> : 'not yet'}
      </p>
      <form
        action={removeTablet}
        onSubmit={(event) => {
          if (!window.confirm(`Remove “${name}”? It will need to be paired again.`)) event.preventDefault()
        }}
      >
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="device-remove">
          Remove
        </button>
      </form>
    </li>
  )
}
