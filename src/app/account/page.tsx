import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { redirect } from 'next/navigation'
import OwnerHeader from '@/components/OwnerHeader'
import { getDb } from '@/lib/db/client'
import { getHousehold, getOwner, listCalendars, listDevices, listPhotos } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'

export const metadata: Metadata = { title: 'Your household · Simply Display' }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The signed-in owner's household, with cards for its display, settings, devices and pairing. */
export default async function AccountPage() {
  // The mode comes from the server's environment at request time, not at build time.
  await connection()
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')

  const db = await getDb()
  const [household, owner, devices, calendars, photos] = await Promise.all([
    getHousehold(db, householdId),
    getOwner(db, householdId),
    listDevices(db, householdId),
    listCalendars(db, householdId),
    listPhotos(db, householdId),
  ])
  const tablets = devices.filter((d) => !d.revokedAt).length

  return (
    <div className="brand-page">
      <OwnerHeader current="household" />
      <main className="owner">
        {household && owner ? (
          <>
            <h1>{household.name}</h1>
            <p className="owner-sub">Signed in as {owner.email}</p>
            <div className="owner-cards">
              <Card href="/" icon="🖼️" title="Open the display" text="See what your tablets are showing right now." />
              <Card
                href="/settings"
                icon="⚙️"
                title="Settings"
                text="Calendars, family members, photos and weather."
                meta={`${plural(calendars.length, 'calendar')} · ${plural(photos.length, 'photo')}`}
              />
              <Card
                href="/devices"
                icon="📱"
                title="Devices"
                text="Rename or remove the tablets showing your display."
                meta={tablets ? `${plural(tablets, 'tablet')} paired` : 'No tablets paired yet'}
              />
              <Card
                href="/pair/approve"
                icon="➕"
                title="Pair a tablet"
                text="On the tablet, open display.cloudful.io and tap Pair a display, then enter the code it shows here."
              />
            </div>
          </>
        ) : (
          <>
            <h1>Household not found</h1>
            <p className="owner-missing">This household no longer exists. Sign out, then sign in again to start a new one.</p>
          </>
        )}
      </main>
    </div>
  )
}

function Card({ href, icon, title, text, meta }: { href: string; icon: string; title: string; text: string; meta?: string }) {
  return (
    <Link className="owner-card" href={href}>
      <span className="owner-card-icon" aria-hidden>
        {icon}
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      {meta ? <p className="owner-card-meta">{meta}</p> : null}
    </Link>
  )
}
