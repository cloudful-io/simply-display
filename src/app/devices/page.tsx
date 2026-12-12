import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { getDb } from '@/lib/db/client'
import { getHousehold, listDevices } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import DeviceItem from './DeviceItem'
import OwnerHeader from '@/components/OwnerHeader'

export const metadata: Metadata = { title: 'Devices · Simply Display' }

/** The household's paired tablets, with rename and remove. Removed tablets aren't listed. */
export default async function DevicesPage() {
  await connection()
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const db = await getDb()
  const [household, devices] = await Promise.all([getHousehold(db, householdId), listDevices(db, householdId)])
  if (!household) redirect('/account')
  const active = devices.filter((d) => !d.revokedAt)

  return (
    <div className="brand-page">
      <OwnerHeader current="devices" />
      <main className="settings">
        <article>
          <h1>Devices</h1>
          <p className="settings-nav">{household.name}</p>
          {active.length ? (
            <ul className="devices">
              {active.map((d) => (
                <DeviceItem
                  key={d.id}
                  id={d.id}
                  name={d.name}
                  pairedAt={new Date(d.createdAt).toISOString()}
                  lastSeenAt={d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : null}
                />
              ))}
            </ul>
          ) : (
            <p className="settings-help">
              No tablets yet. On a tablet, open display.cloudful.io and tap <strong>Pair a display</strong> (or go to
              display.cloudful.io/pair), then <Link href="/pair/approve">enter the code it shows</Link>.
            </p>
          )}
          <p className="settings-help devices-setup">
            Keep each tablet on all day: <Link href="/tablet-setup">tablet setup</Link>.
          </p>
        </article>
      </main>
    </div>
  )
}
