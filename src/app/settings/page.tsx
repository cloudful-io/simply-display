import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getDb } from '@/lib/db/client'
import { getHousehold } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'
import { settingsFromStored, settingsToForm } from '@/lib/settings'
import SettingsForm from './SettingsForm'

export const metadata: Metadata = { title: 'Settings · Simply Display' }

/** The household's display settings (household mode). In single-household mode they're environment variables. */
export default async function SettingsPage() {
  await connection()
  if (appMode() !== 'household') notFound()
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const household = await getHousehold(await getDb(), householdId)
  if (!household) redirect('/account')

  return (
    <main className="settings">
      <article>
        <h1>Settings</h1>
        <p className="settings-nav">
          <Link href="/account">{household.name}</Link> · <Link href="/">Open the display</Link>
        </p>
        <SettingsForm initial={settingsToForm(settingsFromStored(household.settings))} />
      </article>
    </main>
  )
}
