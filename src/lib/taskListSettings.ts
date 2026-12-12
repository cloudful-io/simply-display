/**
 * The Lists part of the settings page: whether Google Tasks access is connected, the owner's task lists to
 * choose from, and saving the choice.
 */
import { encryptionKey } from './crypto'
import { listTaskLists, replaceTaskLists } from './db/households'
import type { Db, HouseholdId } from './db/sql'
import { GoogleAccessError, withAccessToken } from './googleCalendar'
import { hasTasksScopes } from './googleScopes'
import { fetchTaskLists, type GoogleTaskListChoice } from './googleTasks'
import { householdGoogle } from './householdCalendar'
import { MAX_TASK_LISTS } from './taskListChoice'

export type TaskListSettings =
  /** ENCRYPTION_KEY isn't set, so a refresh token couldn't be stored. */
  | { status: 'misconfigured' }
  | { status: 'not-connected' }
  /** Google no longer accepts the grant: the owner needs to connect again. */
  | { status: 'reconnect'; chosen: string[] }
  /** Google couldn't be reached just now. */
  | { status: 'unavailable'; chosen: string[] }
  | {
      status: 'connected'
      /** The owner's lists: the chosen ones first, in the chosen order, then the rest. */
      choices: GoogleTaskListChoice[]
      chosen: string[]
      /** Names of chosen lists Google no longer has; saving drops them. */
      missing: string[]
    }

type Fetch = typeof fetch

/** The owner's Google Tasks access, or null without the Tasks scope. */
export function householdTasksGoogle(db: Db, householdId: HouseholdId, env: NodeJS.ProcessEnv = process.env) {
  return householdGoogle(db, householdId, env, hasTasksScopes)
}

export async function loadTaskListSettings(
  db: Db,
  householdId: HouseholdId,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: Fetch = fetch,
): Promise<TaskListSettings> {
  if (!encryptionKey(env)) return { status: 'misconfigured' }
  const saved = await listTaskLists(db, householdId)
  const names = saved.map((l) => l.displayName)
  const google = await householdTasksGoogle(db, householdId, env)
  if (!google) return saved.length ? { status: 'reconnect', chosen: names } : { status: 'not-connected' }
  let lists: GoogleTaskListChoice[]
  try {
    lists = await withAccessToken(google, (token) => fetchTaskLists(token, fetchImpl), fetchImpl)
  } catch (error) {
    if (error instanceof GoogleAccessError) return { status: 'reconnect', chosen: names }
    console.error('task list settings:', error)
    return { status: 'unavailable', chosen: names }
  }
  const byId = new Map(lists.map((l) => [l.id, l]))
  const chosen = saved.filter((l) => byId.has(l.googleTaskListId)).map((l) => l.googleTaskListId)
  const chosenSet = new Set(chosen)
  return {
    status: 'connected',
    choices: [...chosen.map((id) => byId.get(id)!), ...lists.filter((l) => !chosenSet.has(l.id))],
    chosen,
    missing: saved.filter((l) => !byId.has(l.googleTaskListId)).map((l) => l.displayName),
  }
}

export type SaveTaskListsResult = { ok: true; count: number } | { ok: false; message: string; reconnect?: true }

/**
 * Saves the chosen lists in order. Names come from Google, not the form, and an id that isn't one of the
 * owner's lists is refused.
 */
export async function saveTaskListChoice(
  db: Db,
  householdId: HouseholdId,
  ids: string[],
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: Fetch = fetch,
): Promise<SaveTaskListsResult> {
  if (ids.length > MAX_TASK_LISTS) return { ok: false, message: `Choose at most ${MAX_TASK_LISTS} lists.` }
  const google = await householdTasksGoogle(db, householdId, env)
  if (!google) return { ok: false, message: 'Connect Google Tasks first.', reconnect: true }
  let lists: GoogleTaskListChoice[]
  try {
    lists = await withAccessToken(google, (token) => fetchTaskLists(token, fetchImpl), fetchImpl)
  } catch (error) {
    if (error instanceof GoogleAccessError) {
      return { ok: false, message: 'Google access has stopped working. Reconnect Google, then save again.', reconnect: true }
    }
    console.error('task list settings:', error)
    return { ok: false, message: 'Couldn’t reach Google. Nothing was saved; try again shortly.' }
  }
  const byId = new Map(lists.map((l) => [l.id, l]))
  if (!ids.every((id) => byId.has(id))) return { ok: false, message: 'One of those lists is no longer in your Google account. Reload and try again.' }
  await replaceTaskLists(
    db,
    householdId,
    ids.map((id) => ({ googleTaskListId: id, displayName: byId.get(id)!.name })),
  )
  return { ok: true, count: ids.length }
}
