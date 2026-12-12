/**
 * A household's lists: its chosen Google Tasks lists, read through the owner's Google grant, in the order
 * the owner chose.
 */
import { listTaskLists } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import type { FamilyMember } from './family'
import { GoogleAccessError, withAccessToken } from './googleCalendar'
import { cachedTasks, forgetTasks, mapTasks, setTaskStatus, TaskNotFound, type ListTask } from './googleTasks'
import { householdTasksGoogle } from './taskListSettings'

export interface LoadedList {
  /** Google's id for the list, which ticking an item needs. */
  id: string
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
      const { googleTaskListId: id, displayName: name } = lists[index]
      if (result.status === 'rejected') {
        console.error(`list ${index + 1}:`, result.reason)
        return { id, name, ok: false, tasks: [] }
      }
      return { id, name, ok: true, tasks: mapTasks(result.value, input.family) }
    }),
  }
}

export type TaskStatusResult = { ok: true } | { ok: false; reason: 'not-found' }

/**
 * Marks a task on one of the household's chosen lists done, or open again. A list the household didn't
 * choose, or a task Google doesn't have on that list, is 'not-found'; a refused grant throws GoogleAccessError.
 * The list's cached tasks are dropped, so the next read shows the change.
 */
export async function setHouseholdTaskStatus(
  db: Db,
  householdId: HouseholdId,
  input: { listId: string; taskId: string; completed: boolean; fetchImpl?: typeof fetch },
  env: NodeJS.ProcessEnv = process.env,
): Promise<TaskStatusResult> {
  const { listId, taskId, completed, fetchImpl } = input
  const lists = await listTaskLists(db, householdId)
  if (!lists.some((l) => l.googleTaskListId === listId)) return { ok: false, reason: 'not-found' }
  const google = await householdTasksGoogle(db, householdId, env)
  if (!google) throw new GoogleAccessError('Tasks access has not been granted')
  try {
    await withAccessToken(google, (token) => setTaskStatus(token, listId, taskId, completed, fetchImpl), fetchImpl)
  } catch (error) {
    if (error instanceof TaskNotFound) return { ok: false, reason: 'not-found' }
    throw error
  } finally {
    forgetTasks(google, listId)
  }
  return { ok: true }
}
