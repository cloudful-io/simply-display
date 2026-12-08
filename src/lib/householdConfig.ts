/**
 * Where the display's settings come from: environment variables in single-household mode, the
 * signed-in household's saved settings in household mode.
 */
import { readClientConfig, familyMembers, type ClientConfig } from './config'
import { getDb } from './db/client'
import { getHousehold } from './db/households'
import type { FamilyMember } from './family'
import { currentHouseholdId } from './household'
import { appMode, type AppMode } from './mode'
import {
  clientConfigFromSettings,
  DEFAULT_SETTINGS,
  familyMembersFromSettings,
  settingsFromStored,
  type HouseholdSettings,
} from './settings'

/** The pure choice, for tests: `settings` is the household's (or null if it has none yet). */
export function configFor(mode: AppMode, settings: HouseholdSettings | null, env: NodeJS.ProcessEnv = process.env): ClientConfig {
  return mode === 'household' ? clientConfigFromSettings(settings ?? DEFAULT_SETTINGS) : readClientConfig(env)
}

export function membersFor(mode: AppMode, settings: HouseholdSettings | null, env: NodeJS.ProcessEnv = process.env): FamilyMember[] {
  return mode === 'household' ? familyMembersFromSettings(settings ?? DEFAULT_SETTINGS) : familyMembers(env)
}

/** The signed-in household's settings; null in single-household mode or with no household. */
export async function currentHouseholdSettings(): Promise<HouseholdSettings | null> {
  if (appMode() !== 'household') return null
  const householdId = await currentHouseholdId()
  if (!householdId) return null
  const household = await getHousehold(await getDb(), householdId)
  return household ? settingsFromStored(household.settings) : null
}

export async function currentClientConfig(): Promise<ClientConfig> {
  return configFor(appMode(), await currentHouseholdSettings())
}

export async function currentFamilyMembers(): Promise<FamilyMember[]> {
  return membersFor(appMode(), await currentHouseholdSettings())
}
