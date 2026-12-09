import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getDb } from '@/lib/db/client'
import { getHousehold } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'
import { loadCalendarSettings, type CalendarSettings } from '@/lib/calendarSettings'
import { ENCRYPTION_KEY_PROBLEM } from '@/lib/crypto'
import { settingsFromStored, settingsToForm } from '@/lib/settings'
import { connectCalendars } from './calendarActions'
import CalendarPicker from './CalendarPicker'
import SettingsForm from './SettingsForm'

export const metadata: Metadata = { title: 'Settings · Simply Display' }

/** The household's display settings (household mode). In single-household mode they're environment variables. */
export default async function SettingsPage() {
  await connection()
  if (appMode() !== 'household') notFound()
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const db = await getDb()
  const household = await getHousehold(db, householdId)
  if (!household) redirect('/account')
  const calendars = await loadCalendarSettings(db, householdId)

  return (
    <main className="settings">
      <article>
        <h1>Settings</h1>
        <p className="settings-nav">
          <Link href="/account">{household.name}</Link> · <Link href="/">Open the display</Link>
        </p>
        <Calendars settings={calendars} />
        <SettingsForm initial={settingsToForm(settingsFromStored(household.settings))} />
      </article>
    </main>
  )
}

function ConnectButton({ label }: { label: string }) {
  return (
    <form action={connectCalendars}>
      <button type="submit">{label}</button>
    </form>
  )
}

/** Connecting Google Calendar and choosing which calendars the display shows. */
function Calendars({ settings }: { settings: CalendarSettings }) {
  const savedList = (names: string[]) =>
    names.length ? <p className="settings-help">Showing now: {names.join(', ')}.</p> : null
  return (
    <section className="settings-section" id="calendars" aria-labelledby="calendars-title">
      <h2 id="calendars-title">Calendars</h2>
      {settings.status === 'misconfigured' ? (
        <p className="settings-error">Calendars can’t be connected yet: {ENCRYPTION_KEY_PROBLEM}</p>
      ) : settings.status === 'not-connected' ? (
        <>
          <p className="settings-help">
            Show your Google calendars on the display. Google will ask you to allow read-only access to your calendars; the display
            never changes them.
          </p>
          <ConnectButton label="Connect Google Calendar" />
        </>
      ) : settings.status === 'reconnect' ? (
        <>
          <p className="settings-error">
            Google access has stopped working, so the display can’t update its calendars. Tablets keep showing what they last loaded.
          </p>
          {savedList(settings.chosen)}
          <ConnectButton label="Reconnect Google" />
        </>
      ) : settings.status === 'unavailable' ? (
        <>
          <p className="settings-error">Couldn’t reach Google just now. Reload the page to choose calendars.</p>
          {savedList(settings.chosen)}
        </>
      ) : (
        <>
          {settings.missing.length ? (
            <p className="settings-error">
              No longer in your Google account, and removed when you save: {settings.missing.join(', ')}.
            </p>
          ) : null}
          <CalendarPicker choices={settings.choices} chosen={settings.chosen} />
        </>
      )}
    </section>
  )
}
