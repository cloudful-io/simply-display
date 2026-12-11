import type { Metadata } from 'next'
import { connection } from 'next/server'
import PairingScreen from './PairingScreen'

export const metadata: Metadata = { title: 'Pair this tablet · Simply Display' }

/** What an unpaired tablet shows: a code for the owner to approve. */
export default async function PairPage() {
  await connection()
  return <PairingScreen />
}
