'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getDb } from '@/lib/db/client'
import { renameDevice, revokeDevice } from '@/lib/db/households'
import { checkDeviceName } from '@/lib/devices'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'

export interface RenameState {
  name: string
  error?: string
  saved?: boolean
}

/** The signed-in owner's household; the proxy only lets owners reach these actions. */
async function household() {
  if (appMode() !== 'household') redirect('/')
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  return householdId
}

export async function renameTablet(_previous: RenameState, data: FormData): Promise<RenameState> {
  const householdId = await household()
  const typed = String(data.get('name') ?? '')
  const checked = checkDeviceName(typed)
  if (!checked.ok) return { name: typed, error: checked.error }
  // Scoped to this household: another household's device id simply isn't found.
  if (!(await renameDevice(await getDb(), householdId, String(data.get('id') ?? ''), checked.name))) {
    return { name: typed, error: 'That tablet isn’t in your household any more.' }
  }
  revalidatePath('/devices')
  return { name: checked.name, saved: true }
}

/** Removing revokes the device: its next request finds no device, and it returns to pairing (#25). */
export async function removeTablet(data: FormData): Promise<void> {
  const householdId = await household()
  await revokeDevice(await getDb(), householdId, String(data.get('id') ?? ''))
  revalidatePath('/devices')
}
