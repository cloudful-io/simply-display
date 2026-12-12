'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { MAX_DEVICE_NAME } from '@/lib/devices'
import { approveTablet, type ApproveState } from './actions'

export default function ApproveForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState<ApproveState, FormData>(approveTablet, { code, name: '', errors: {} })

  if (state.paired) {
    return (
      <div className="approve">
        <h1>Tablet paired</h1>
        <p role="status">
          “{state.paired}” is paired. It switches to the display within a few seconds.
        </p>
        <p>
          To keep it on all day, see <Link href="/tablet-setup">setting up your tablet</Link>. If you then add it to an
          iPad’s home screen, pair it once more from the icon.
        </p>
        <p>
          <Link href="/devices">See your devices</Link> · <Link href="/pair/approve">Pair another tablet</Link>
        </p>
      </div>
    )
  }

  const { errors } = state
  return (
    <form action={action} className="approve" noValidate>
      <h1>Pair a tablet</h1>
      <p>
        On the tablet, open display.cloudful.io and tap <strong>Pair a display</strong> (or go to display.cloudful.io/pair),
        then enter the code it shows.
      </p>
      <label>
        Code on the tablet
        <input
          name="code"
          defaultValue={state.code}
          placeholder="K7P-4QD"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="approve-code"
          aria-invalid={errors.code ? true : undefined}
          aria-describedby={errors.code ? 'code-error' : undefined}
        />
      </label>
      {errors.code ? (
        <p id="code-error" className="login-error" role="alert">
          {errors.code}
        </p>
      ) : null}
      <label>
        Name this tablet
        <input
          name="name"
          defaultValue={state.name}
          placeholder="Kitchen tablet"
          maxLength={MAX_DEVICE_NAME}
          autoComplete="off"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? 'name-error' : undefined}
        />
      </label>
      {errors.name ? (
        <p id="name-error" className="login-error" role="alert">
          {errors.name}
        </p>
      ) : null}
      <button type="submit" disabled={pending}>
        {pending ? 'Pairing…' : 'Pair tablet'}
      </button>
      <p className="login-legal">
        <Link href="/account">Back to your household</Link>
      </p>
    </form>
  )
}
