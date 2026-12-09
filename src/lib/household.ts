import { headers } from 'next/headers'
import { isUuid, type HouseholdId } from './db/sql'
import { HOUSEHOLD_HEADER, VIEWER_HEADER, type Viewer } from './gate'

/**
 * The household this request is for, from the header the proxy sets after checking the owner's
 * session or a paired tablet's device token (it removes any copy the browser sent). Owner pages are
 * closed to device tokens by the proxy. Null in single-household mode or when neither was sent.
 */
export async function currentHouseholdId(): Promise<HouseholdId | null> {
  const value = (await headers()).get(HOUSEHOLD_HEADER)
  return value && isUuid(value) ? (value as HouseholdId) : null
}

/** Whether this request came from the household's owner or one of its tablets (set by the proxy); null outside household mode. */
export async function currentViewer(): Promise<Viewer | null> {
  const value = (await headers()).get(VIEWER_HEADER)
  return value === 'owner' || value === 'device' ? value : null
}
