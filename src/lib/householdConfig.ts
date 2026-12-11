/** The display's settings: the signed-in household's saved settings, or the defaults until it saves some. */
import type { ClientConfig } from './config'
import { getDb } from './db/client'
import { getHousehold } from './db/households'
import type { FamilyMember } from './family'
import { currentHouseholdId } from './household'
import {
  clientConfigFromSettings,
  DEFAULT_SETTINGS,
  familyMembersFromSettings,
  settingsFromStored,
  type HouseholdSettings,
} from './settings'

/** The signed-in household's settings; null with no household. */
export async function currentHouseholdSettings(): Promise<HouseholdSettings | null> {
  const householdId = await currentHouseholdId()
  if (!householdId) return null
  const household = await getHousehold(await getDb(), householdId)
  return household ? settingsFromStored(household.settings) : null
}

export async function currentClientConfig(): Promise<ClientConfig> {
  return clientConfigFromSettings((await currentHouseholdSettings()) ?? DEFAULT_SETTINGS)
}

export async function currentFamilyMembers(): Promise<FamilyMember[]> {
  return familyMembersFromSettings((await currentHouseholdSettings()) ?? DEFAULT_SETTINGS)
}
