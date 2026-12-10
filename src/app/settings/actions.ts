'use server'

import { redirect } from 'next/navigation'
import { getDb } from '@/lib/db/client'
import { getHousehold, updateHouseholdSettings } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'
import {
  isSettingsPart,
  settingsFormFromData,
  settingsFromStored,
  settingsToForm,
  validateSettings,
  withSettingsPart,
  type SettingsErrors,
  type SettingsForm,
} from '@/lib/settings'

export interface SaveState {
  form: SettingsForm
  errors: SettingsErrors
  /** A problem that isn't about one field. */
  message?: string
  saved: boolean
  /** Counts submissions, so the form re-renders with the values the server kept. */
  version: number
}

/**
 * Saves one part of the settings (the form's `part` field: members, weather or timing), keeping the
 * others as saved, so each part of the page saves on its own.
 */
export async function saveSettings(previous: SaveState, data: FormData): Promise<SaveState> {
  const version = previous.version + 1
  const submitted = settingsFormFromData(data)
  const part = data.get('part')
  if (appMode() !== 'household') return { form: submitted, errors: {}, message: 'Settings are only saved in household mode.', saved: false, version }
  // Set by the proxy from the owner's session; this action can't be reached without one.
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  if (!isSettingsPart(part)) return { form: previous.form, errors: {}, message: 'Reload the page and try again.', saved: false, version }

  const db = await getDb()
  const household = await getHousehold(db, householdId)
  if (!household) return { form: submitted, errors: {}, message: 'This household no longer exists.', saved: false, version }
  const form = withSettingsPart(settingsToForm(settingsFromStored(household.settings)), submitted, part)
  const result = validateSettings(form)
  if (!result.ok) return { form, errors: result.errors, saved: false, version }

  // Keep anything else stored with the household (such as settings added by later features).
  await updateHouseholdSettings(db, householdId, { ...household.settings, ...result.settings })
  return { form: settingsToForm(result.settings), errors: {}, saved: true, version }
}
