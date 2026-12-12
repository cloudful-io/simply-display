'use server'

import { redirect } from 'next/navigation'
import { connectParams, signIn } from '@/auth'
import { getDb } from '@/lib/db/client'
import { getOwner } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { chosenTaskListIds } from '@/lib/taskListChoice'
import { saveTaskListChoice } from '@/lib/taskListSettings'
import type { CalendarSaveState } from './calendarActions'

/** Sends the owner to Google to grant Google Tasks access, then back to the Lists section. */
export async function connectTasks() {
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const owner = await getOwner(await getDb(), householdId)
  if (!owner) redirect('/account')
  await signIn('google', { redirectTo: '/settings#lists' }, connectParams('tasks', owner.email))
}

export async function saveTaskLists(_previous: CalendarSaveState, data: FormData): Promise<CalendarSaveState> {
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const result = await saveTaskListChoice(await getDb(), householdId, chosenTaskListIds(data))
  if (!result.ok) return { message: result.message, saved: false, reconnect: result.reconnect }
  return {
    message: result.count ? 'Saved. The display picks up the change within a few minutes.' : 'Saved. No lists will be shown.',
    saved: true,
  }
}
