/** The Google access household mode asks for beyond sign-in. All read-only. */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
] as const

/** The Photos Picker: only the photos the owner picks, never their library. */
export const PHOTOS_SCOPES = ['https://www.googleapis.com/auth/photospicker.mediaitems.readonly'] as const

export function hasCalendarScopes(scopes: readonly string[]): boolean {
  return CALENDAR_SCOPES.every((s) => scopes.includes(s))
}

export function hasPhotosScopes(scopes: readonly string[]): boolean {
  return PHOTOS_SCOPES.every((s) => scopes.includes(s))
}

/** Which Google feature an owner connects; each asks for its own scopes, added to what was granted before. */
export type GoogleFeature = 'calendar' | 'photos'

export const FEATURE_SCOPES: Record<GoogleFeature, readonly string[]> = { calendar: CALENDAR_SCOPES, photos: PHOTOS_SCOPES }
