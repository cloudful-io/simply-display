'use server'

import { redirect } from 'next/navigation'
import { connectCalendarParams, signIn } from '@/auth'
import { chosenCalendarIds } from '@/lib/calendarChoice'
import { saveCalendarChoice } from '@/lib/calendarSettings'
import { getDb } from '@/lib/db/client'
import { getOwner } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'

export interface CalendarSaveState {
  message: string
  saved: boolean
  /** Google access has to be granted again before saving can work. */
  reconnect?: boolean
}

/** Sends the owner to Google to grant read-only calendar access, then back to the Calendars section. */
export async function connectCalendars() {
  if (appMode() !== 'household') return
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const owner = await getOwner(await getDb(), householdId)
  if (!owner) redirect('/account')
  await signIn('google', { redirectTo: '/settings#calendars' }, connectCalendarParams(owner.email))
}

export async function saveCalendars(_previous: CalendarSaveState, data: FormData): Promise<CalendarSaveState> {
  if (appMode() !== 'household') return { message: 'Calendars are only chosen in household mode.', saved: false }
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  const result = await saveCalendarChoice(await getDb(), householdId, chosenCalendarIds(data))
  if (!result.ok) return { message: result.message, saved: false, reconnect: result.reconnect }
  return {
    message: result.count ? 'Saved. The display picks up the change within a few minutes.' : 'Saved. No calendars will be shown.',
    saved: true,
  }
}
