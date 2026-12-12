import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { currentHouseholdId } from '@/lib/household'
import { formatPairingCode, normalizePairingCode } from '@/lib/pairing'
import ApproveForm from './ApproveForm'
import OwnerHeader from '@/components/OwnerHeader'

export const metadata: Metadata = { title: 'Pair a tablet · Simply Display' }

/** The owner approves a tablet's code (typed, or filled in from the tablet's QR code) and names it. */
export default async function ApprovePage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  await connection()
  if (!(await currentHouseholdId())) redirect('/signin')
  const { code } = await searchParams
  const valid = normalizePairingCode(typeof code === 'string' ? code : '')

  return (
    <div className="brand-page">
      <OwnerHeader current="pair" />
      <main className="login">
        <ApproveForm code={valid ? formatPairingCode(valid) : ''} />
      </main>
    </div>
  )
}
