'use server'

import { redirect } from 'next/navigation'
import { signOut } from '@/auth'
import { getDb } from '@/lib/db/client'
import { getHousehold } from '@/lib/db/households'
import { currentHouseholdId, currentViewer } from '@/lib/household'
import { deleteHouseholdEverywhere, type DeletionResult } from '@/lib/householdDeletion'
import { confirmsName } from '@/lib/confirmName'
import { appMode } from '@/lib/mode'
import { photoStoreConfigured, rawBlobStore } from '@/lib/photoStore'

export interface DeleteState {
  message?: string
}

/**
 * Deletes the signed-in owner's household and everything it keeps (see householdDeletion.ts), then
 * signs the owner out. The owner confirms by typing the household's name.
 */
export async function deleteHouseholdAction(_previous: DeleteState, data: FormData): Promise<DeleteState> {
  if (appMode() !== 'household') redirect('/')
  const householdId = await currentHouseholdId()
  // Only the owner deletes; tablets never reach the settings page, but check anyway.
  if (!householdId || (await currentViewer()) !== 'owner') redirect('/signin')
  const db = await getDb()
  const household = await getHousehold(db, householdId)
  if (!household) redirect('/account')
  const typed = data.get('confirm')
  if (typeof typed !== 'string' || !confirmsName(typed, household.name)) {
    return { message: `Type the household’s name, “${household.name}”, to confirm.` }
  }

  let result: DeletionResult
  try {
    // Deleting doesn't need to read the files, so the store is used as is (no decryption).
    result = await deleteHouseholdEverywhere(db, householdId, { store: photoStoreConfigured() ? rawBlobStore(process.env) : null })
  } catch (error) {
    console.error('household deletion failed:', error)
    return { message: 'Couldn’t delete the household just now. It’s still here; try again in a moment.' }
  }
  const notice = { revoked: 'revoked', failed: 'revoke-failed', 'no-grant': '1' }[result.google]
  await signOut({ redirectTo: `/signin?deleted=${notice}` })
  return {}
}
