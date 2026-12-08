import { headers } from 'next/headers'
import { isUuid, type HouseholdId } from './db/sql'
import { HOUSEHOLD_HEADER } from './gate'

/**
 * The signed-in owner's household for this request, from the header the proxy sets after checking
 * the session (it removes any copy the browser sent). Null in single-household mode or when signed out.
 */
export async function currentHouseholdId(): Promise<HouseholdId | null> {
  const value = (await headers()).get(HOUSEHOLD_HEADER)
  return value && isUuid(value) ? (value as HouseholdId) : null
}
