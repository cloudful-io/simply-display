import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { notFound, redirect } from 'next/navigation'
import { signOut } from '@/auth'
import { getDb } from '@/lib/db/client'
import { getHousehold, getOwner } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'

export const metadata: Metadata = { title: 'Your household · Simply Display' }

/** The signed-in owner's household, with links to its display, settings and devices. */
export default async function AccountPage() {
  // The mode comes from the server's environment at request time, not at build time.
  await connection()
  if (appMode() !== 'household') notFound()
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')

  const db = await getDb()
  const [household, owner] = await Promise.all([getHousehold(db, householdId), getOwner(db, householdId)])

  async function signOutOwner() {
    'use server'
    await signOut({ redirectTo: '/signin' })
  }

  return (
    <main className="login">
      <form action={signOutOwner}>
        <h1>{household?.name ?? 'Household not found'}</h1>
        {household && owner ? (
          <>
            <p>Signed in as {owner.email}.</p>
            <p>
              <Link href="/">Open the display</Link> · <Link href="/settings">Settings</Link> · <Link href="/devices">Devices</Link> ·{' '}
              <Link href="/pair/approve">Pair a tablet</Link>
            </p>
          </>
        ) : (
          <p className="login-error">This household no longer exists. Sign out, then sign in again to start a new one.</p>
        )}
        <button type="submit">Sign out</button>
      </form>
    </main>
  )
}
