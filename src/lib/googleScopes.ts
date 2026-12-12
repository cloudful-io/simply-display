/** The Google access the app asks for beyond sign-in. Read-only, except Tasks (see TASKS_SCOPES). */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
] as const

/** The Photos Picker: only the photos the owner picks, never their library. */
export const PHOTOS_SCOPES = ['https://www.googleapis.com/auth/photospicker.mediaitems.readonly'] as const

/**
 * Google Tasks. Google has no narrower scope that can mark a task completed, so this one could also create,
 * edit and delete tasks; the app only ever reads the chosen lists and changes a task's completed status.
 */
export const TASKS_SCOPES = ['https://www.googleapis.com/auth/tasks'] as const

export function hasCalendarScopes(scopes: readonly string[]): boolean {
  return CALENDAR_SCOPES.every((s) => scopes.includes(s))
}

export function hasPhotosScopes(scopes: readonly string[]): boolean {
  return PHOTOS_SCOPES.every((s) => scopes.includes(s))
}

export function hasTasksScopes(scopes: readonly string[]): boolean {
  return TASKS_SCOPES.every((s) => scopes.includes(s))
}

/** Which Google feature an owner connects; each asks for its own scopes, added to what was granted before. */
export type GoogleFeature = 'calendar' | 'photos' | 'tasks'

export const FEATURE_SCOPES: Record<GoogleFeature, readonly string[]> = { calendar: CALENDAR_SCOPES, photos: PHOTOS_SCOPES, tasks: TASKS_SCOPES }
