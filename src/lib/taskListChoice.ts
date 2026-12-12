/** The task list picker's rules, shared by the settings form (browser) and its action (server). */

/** At most this many lists on the display. */
export const MAX_TASK_LISTS = 6

/** Ids from the picker form, in the order chosen: duplicates and blanks dropped. */
export function chosenTaskListIds(data: FormData): string[] {
  const ids = data.getAll('tasklist').filter((v): v is string => typeof v === 'string' && v.trim() !== '')
  return [...new Set(ids)]
}
