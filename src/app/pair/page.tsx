import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { appMode } from '@/lib/mode'
import PairingScreen from './PairingScreen'

export const metadata: Metadata = { title: 'Pair this tablet · Simply Display' }

/** What an unpaired tablet shows in household mode: a code for the owner to approve. */
export default async function PairPage() {
  await connection()
  if (appMode() !== 'household') notFound()
  return <PairingScreen />
}
