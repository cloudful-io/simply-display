/**
 * A household's lists: its chosen Google Tasks lists, read through the owner's Google grant, in the order
 * the owner chose.
 */
import { listTaskLists } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import type { FamilyMember } from './family'
import { GoogleAccessError } from './googleCalendar'
import { cachedTasks, mapTasks, type ListTask } from './googleTasks'
import { householdTasksGoogle } from './taskListSettings'

export interface LoadedList {
  name: string
  /** False when this list failed to load on its own; its tasks are then empty. */
  ok: boolean
  tasks: ListTask[]
}

export interface ListsView {
  lists: LoadedList[]
  /** No lists chosen in Settings. */
  notice?: 'no-lists'
}

/**
 * The household's lists. A list that fails on its own is marked as not loaded; if Google no longer accepts
 * the owner's grant this throws GoogleAccessError instead, so tablets keep what they last showed.
 */
export async function householdListsView(
  db: Db,
  householdId: HouseholdId,
  input: { family: FamilyMember[]; fetchImpl?: typeof fetch },
  env: NodeJS.ProcessEnv = process.env,
): Promise<ListsView> {
  const lists = await listTaskLists(db, householdId)
  if (lists.length === 0) return { lists: [], notice: 'no-lists' }
  const google = await householdTasksGoogle(db, householdId, env)
  if (!google) throw new GoogleAccessError('Tasks access has not been granted')

  const results = await Promise.allSettled(lists.map((l) => cachedTasks(google, l.googleTaskListId, input.fetchImpl)))
  const accessError = results.find((r) => r.status === 'rejected' && r.reason instanceof GoogleAccessError)
  if (accessError) throw (accessError as PromiseRejectedResult).reason
  return {
    lists: results.map((result, index): LoadedList => {
      const name = lists[index].displayName
      if (result.status === 'rejected') {
        console.error(`list ${index + 1}:`, result.reason)
        return { name, ok: false, tasks: [] }
      }
      return { name, ok: true, tasks: mapTasks(result.value, input.family) }
    }),
  }
}
