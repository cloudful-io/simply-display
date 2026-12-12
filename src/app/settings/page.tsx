import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getDb } from '@/lib/db/client'
import { getHousehold } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { loadCalendarSettings, type CalendarSettings } from '@/lib/calendarSettings'
import { ENCRYPTION_KEY_PROBLEM } from '@/lib/crypto'
import { settingsFromStored, settingsToForm } from '@/lib/settings'
import { loadPhotoSettings, type PhotoSettings } from '@/lib/photoSettings'
import { loadTaskListSettings, type TaskListSettings } from '@/lib/taskListSettings'
import { connectCalendars } from './calendarActions'
import CalendarPicker from './CalendarPicker'
import { connectPhotos } from './photoActions'
import PhotoPicker from './PhotoPicker'
import { connectTasks } from './taskListActions'
import TaskListPicker from './TaskListPicker'
import DeleteHousehold from './DeleteHousehold'
import SettingsForm from './SettingsForm'
import SettingsTabs from './SettingsTabs'
import OwnerHeader from '@/components/OwnerHeader'

export const metadata: Metadata = { title: 'Settings · Simply Display' }

/** The household's display settings. */
export default async function SettingsPage() {
  await connection()
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const db = await getDb()
  const household = await getHousehold(db, householdId)
  if (!household) redirect('/account')
  const form = settingsToForm(settingsFromStored(household.settings))
  const [calendars, lists, photos] = await Promise.all([
    loadCalendarSettings(db, householdId),
    loadTaskListSettings(db, householdId),
    loadPhotoSettings(db, householdId),
  ])

  return (
    <div className="brand-page">
      <OwnerHeader current="settings" />
      <main className="settings">
        <article>
          <h1>Settings</h1>
          <p className="settings-nav">
            {household.name} · <Link href="/">Open the display</Link>
          </p>
          <SettingsTabs
            tabs={[
              {
                id: 'calendars',
                label: 'Calendars',
                alert: calendars.status === 'reconnect' || (calendars.status === 'connected' && calendars.missing.length > 0),
                content: (
                  <>
                    <Calendars settings={calendars} />
                    <SettingsForm initial={form} part="members" />
                  </>
                ),
              },
              {
                id: 'lists',
                label: 'Lists',
                alert: lists.status === 'reconnect' || (lists.status === 'connected' && lists.missing.length > 0),
                content: <Lists settings={lists} />,
              },
              {
                id: 'photos',
                label: 'Photos',
                alert: photos.status === 'misconfigured',
                content: (
                  <>
                    <Photos settings={photos} />
                    <SettingsForm initial={form} part="timing" />
                  </>
                ),
              },
              { id: 'weather', label: 'Weather', content: <SettingsForm initial={form} part="weather" /> },
              { id: 'household', label: 'Household', content: <DeleteHousehold name={household.name} /> },
            ]}
          />
        </article>
      </main>
    </div>
  )
}

function ConnectButton({ label, action = connectCalendars }: { label: string; action?: () => Promise<void> }) {
  return (
    <form action={action}>
      <button type="submit">{label}</button>
    </form>
  )
}

/** Connecting Google Calendar and choosing which calendars the display shows. */
function Calendars({ settings }: { settings: CalendarSettings }) {
  const savedList = (names: string[]) =>
    names.length ? <p className="settings-help">Showing now: {names.join(', ')}.</p> : null
  return (
    <div className="settings-section">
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
    </div>
  )
}

/** Connecting Google Tasks and choosing which lists the display shows. */
function Lists({ settings }: { settings: TaskListSettings }) {
  const savedList = (names: string[]) =>
    names.length ? <p className="settings-help">Showing now: {names.join(', ')}.</p> : null
  return (
    <div className="settings-section">
      {settings.status === 'misconfigured' ? (
        <p className="settings-error">Lists can’t be connected yet: {ENCRYPTION_KEY_PROBLEM}</p>
      ) : settings.status === 'not-connected' ? (
        <>
          <p className="settings-help">
            Show your Google Tasks lists, such as a shopping list or chores, on the display. Add and edit them in Google Tasks on
            your phone. Google will ask you to allow access to your tasks; the display only ever reads your chosen lists and marks
            items done, and never adds, edits or deletes tasks.
          </p>
          <ConnectButton label="Connect Google Tasks" action={connectTasks} />
        </>
      ) : settings.status === 'reconnect' ? (
        <>
          <p className="settings-error">
            Google access to your tasks has stopped working, so the display can’t update its lists. Tablets keep showing what they
            last loaded.
          </p>
          {savedList(settings.chosen)}
          <ConnectButton label="Reconnect Google" action={connectTasks} />
        </>
      ) : settings.status === 'unavailable' ? (
        <>
          <p className="settings-error">Couldn’t reach Google just now. Reload the page to choose lists.</p>
          {savedList(settings.chosen)}
        </>
      ) : (
        <>
          {settings.missing.length ? (
            <p className="settings-error">No longer in your Google account, and removed when you save: {settings.missing.join(', ')}.</p>
          ) : null}
          {settings.choices.length ? (
            <TaskListPicker choices={settings.choices} chosen={settings.chosen} />
          ) : (
            <p className="settings-help">You have no Google Tasks lists yet. Create one in Google Tasks, then reload this page.</p>
          )}
        </>
      )}
    </div>
  )
}

/** Picking photos for the slideshow in the Google Photos Picker. */
function Photos({ settings }: { settings: PhotoSettings }) {
  return (
    <div className="settings-section">
      {settings.status === 'misconfigured' ? (
        <p className="settings-error">Photos can’t be picked yet: {settings.problem}</p>
      ) : settings.status === 'not-connected' ? (
        <>
          <p className="settings-help">
            Pick photos for the slideshow in Google Photos. Google will ask you to allow access to the photos you pick; the display
            never sees the rest of your library.
            {settings.count ? ` The display has ${settings.count} photos already; they keep showing.` : ''}
          </p>
          <form action={connectPhotos}>
            <button type="submit">Connect Google Photos</button>
          </form>
        </>
      ) : (
        <PhotoPicker photos={settings.photos} />
      )}
    </div>
  )
}
