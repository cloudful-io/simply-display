'use client'

import { useActionState, useState } from 'react'
import { confirmsName } from '@/lib/confirmName'
import { deleteHouseholdAction, type DeleteState } from './householdActions'

/** Deleting the household, confirmed by typing its name. */
export default function DeleteHousehold({ name }: { name: string }) {
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteHouseholdAction, {})
  const [typed, setTyped] = useState('')
  const matches = confirmsName(typed, name)

  return (
    <form action={action} className="settings-section settings-danger">
      <h2>Delete household</h2>
      <p className="settings-help">
        This deletes “{name}” for good: its settings, calendars, family members, photo copies and paired tablets, and the Google
        access it was given (Google is told to revoke it). Tablets go back to the pairing screen. It can’t be undone; signing in
        again starts a new, empty household.
      </p>
      <label>
        Type “{name}” to confirm
        <input name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
      </label>
      <div className="settings-actions">
        <button type="submit" className="settings-delete" disabled={!matches || pending}>
          {pending ? 'Deleting…' : 'Delete household'}
        </button>
        <p role="status" className="settings-error">
          {state.message}
        </p>
      </div>
    </form>
  )
}
