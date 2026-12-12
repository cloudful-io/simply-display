/**
 * The Google Tasks API: the owner's task lists, and the open tasks on a list mapped to `ListTask`.
 * Responses are cached per household for about a minute, so several tablets refreshing at once cost one
 * request per list. The only write is `setTaskStatus` (marking a task done, or open again, #78); the app never
 * creates, edits or deletes tasks.
 */
import { toPlainText } from './calendar'
import { extractMemberTags, type FamilyMember } from './family'
import { ApiUnauthorized, CACHE_MS, GoogleAccessError, TtlCache, withAccessToken, type HouseholdGoogle } from './googleCalendar'

export { TASKS_SCOPES, hasTasksScopes } from './googleScopes'

type Fetch = typeof fetch

const API = 'https://tasks.googleapis.com/tasks/v1'
const REQUEST_TIMEOUT_MS = 10_000
/** Lists Google returns per page, and the pages read: far more lists than anyone keeps. */
const LIST_PAGE_SIZE = 100
const MAX_LIST_PAGES = 5
/** Open tasks read per list: one page. A longer list shows its first 100. */
export const MAX_TASKS = 100
const MAX_NAME = 80
const MAX_TITLE = 200
const MAX_NOTES = 1000

/** A task Google doesn't have on that list (deleted, moved, or never there). */
export class TaskNotFound extends Error {
  constructor() {
    super('Google Tasks has no such task on that list')
  }
}

/** A request to the Tasks API. 401 and a missing scope are access errors, as for the Calendar API. */
async function apiRequest<T>(
  path: string,
  params: Record<string, string>,
  accessToken: string,
  fetchImpl: Fetch,
  write?: { method: 'PATCH'; body: unknown },
): Promise<T> {
  const res = await fetchImpl(`${API}${path}?${new URLSearchParams(params)}`, {
    method: write?.method ?? 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, ...(write ? { 'Content-Type': 'application/json' } : {}) },
    body: write ? JSON.stringify(write.body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (res.ok) return (await res.json()) as T
  const body = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } }
  const reason = body.error?.errors?.[0]?.reason
  if (res.status === 401) throw new ApiUnauthorized()
  if (res.status === 404 || (res.status === 400 && reason === 'invalid')) throw new TaskNotFound()
  if (res.status === 403 && (reason === 'insufficientPermissions' || /scope/i.test(body.error?.message ?? ''))) {
    throw new GoogleAccessError('Tasks access was not granted')
  }
  throw new Error(`Google Tasks request failed with status ${res.status}${reason ? ` (${reason})` : ''}`)
}

// ---------- Task lists ----------

export interface GoogleTaskListChoice {
  id: string
  name: string
}

interface TaskListsResponse {
  items?: { id?: string; title?: string }[]
  nextPageToken?: string
}

/** The owner's task lists, in Google's order. */
export async function fetchTaskLists(accessToken: string, fetchImpl: Fetch = fetch): Promise<GoogleTaskListChoice[]> {
  const out: GoogleTaskListChoice[] = []
  let pageToken: string | undefined
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const body = await apiRequest<TaskListsResponse>(
      '/users/@me/lists',
      { maxResults: String(LIST_PAGE_SIZE), fields: 'nextPageToken,items(id,title)', ...(pageToken ? { pageToken } : {}) },
      accessToken,
      fetchImpl,
    )
    for (const item of body.items ?? []) {
      if (item.id) out.push({ id: item.id, name: (item.title?.trim() || 'Untitled list').slice(0, MAX_NAME) })
    }
    pageToken = body.nextPageToken
    if (!pageToken) break
  }
  return out
}

// ---------- Tasks ----------

/** The fields of a tasks.list item that are read (see TASK_FIELDS). */
export interface GoogleTask {
  id?: string
  title?: string
  notes?: string
  /** RFC 3339, but only the date means anything: Google doesn't keep a due time. */
  due?: string
  parent?: string
  /** Zero-padded, so it sorts as text. */
  position?: string
  status?: string
}

const TASK_FIELDS = 'items(id,title,notes,due,parent,position,status)'

/** One open task, as the display gets it. */
export interface ListTask {
  id: string
  title: string
  /** Notes as plain text, with lines holding only member tags removed. */
  notes: string
  /** "YYYY-MM-DD", or null without a due date. */
  due: string | null
  /** The parent task's id for a sub-task, which follows its parent; null otherwise. */
  parent: string | null
  /** Indexes into the household's family members, from @ tags in the title or notes. */
  members: number[]
}

/** One list's open tasks, up to MAX_TASKS, as Google returns them. */
export async function fetchTasks(accessToken: string, listId: string, fetchImpl: Fetch = fetch): Promise<GoogleTask[]> {
  const body = await apiRequest<{ items?: GoogleTask[] }>(
    `/lists/${encodeURIComponent(listId)}/tasks`,
    { maxResults: String(MAX_TASKS), showCompleted: 'false', showHidden: 'false', showDeleted: 'false', fields: TASK_FIELDS },
    accessToken,
    fetchImpl,
  )
  return body.items ?? []
}

/**
 * Google's tasks as the display shows them: open tasks with a title, top-level tasks in Google's order with
 * each one's sub-tasks after it. A sub-task whose parent isn't among them is shown at the top level.
 */
export function mapTasks(items: GoogleTask[], family: FamilyMember[]): ListTask[] {
  const open = items.filter((t): t is GoogleTask & { id: string } => Boolean(t.id && t.title?.trim()) && t.status !== 'completed')
  const ids = new Set(open.map((t) => t.id))
  const byPosition = (a: GoogleTask, b: GoogleTask) => (a.position ?? '').localeCompare(b.position ?? '')
  const top = open.filter((t) => !t.parent || !ids.has(t.parent)).sort(byPosition)
  const children = (id: string) => open.filter((t) => t.parent === id).sort(byPosition)
  return top.flatMap((t) => [t, ...children(t.id)]).map((t) => mapTask(t, family, ids))
}

function mapTask(task: GoogleTask & { id: string }, family: FamilyMember[], ids: Set<string>): ListTask {
  const title = extractMemberTags(task.title!.trim(), family)
  const notes = extractMemberTags(toPlainText(task.notes ?? ''), family)
  return {
    id: task.id,
    title: (title.text || task.title!.trim()).slice(0, MAX_TITLE),
    notes: notes.text.slice(0, MAX_NOTES),
    due: task.due && /^\d{4}-\d{2}-\d{2}/.test(task.due) ? task.due.slice(0, 10) : null,
    parent: task.parent && ids.has(task.parent) ? task.parent : null,
    members: [...new Set([...title.members, ...notes.members])].sort((a, b) => a - b),
  }
}

/**
 * Marks a task done, or open again (Undo). The only change the app makes in Google Tasks: the request
 * sends the task's status and nothing else, so its title, notes and due date can't be touched.
 */
export async function setTaskStatus(
  accessToken: string,
  listId: string,
  taskId: string,
  completed: boolean,
  fetchImpl: Fetch = fetch,
): Promise<void> {
  // Reopening also clears the completion time, as Google's own apps do.
  const body = completed ? { status: 'completed' } : { status: 'needsAction', completed: null }
  await apiRequest<unknown>(
    `/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
    { fields: 'id,status' },
    accessToken,
    fetchImpl,
    { method: 'PATCH', body },
  )
}

// ---------- A household's lists ----------

const taskPages = new TtlCache<GoogleTask[]>(CACHE_MS)

/** Drops a list's cached tasks, after a tick, so the next read asks Google. */
export function forgetTasks(google: HouseholdGoogle, listId: string): void {
  taskPages.delete(`${google.grantKey}\n${listId}`)
}

/** One list's open tasks, from the cache when it's fresh. */
export function cachedTasks(google: HouseholdGoogle, listId: string, fetchImpl: Fetch = fetch): Promise<GoogleTask[]> {
  return taskPages.get(`${google.grantKey}\n${listId}`, () =>
    withAccessToken(google, (token) => fetchTasks(token, listId, fetchImpl), fetchImpl),
  )
}
