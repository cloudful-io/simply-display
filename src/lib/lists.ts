/** How the display orders and labels list items. Pure, so it runs in the browser and in tests. */
import { addDays } from './dates'
import type { ListTask } from './googleTasks'

/**
 * Items with a due date first, earliest first; then the rest in Google's order. Sub-tasks stay right after
 * their parent and move with it (their own due dates don't reorder them). Sorting is stable, so items due
 * the same day keep Google's order.
 */
export function orderTasks(tasks: ListTask[]): ListTask[] {
  const top = tasks.filter((t) => !t.parent)
  const children = (id: string) => tasks.filter((t) => t.parent === id)
  const dated = top.filter((t) => t.due).sort((a, b) => a.due!.localeCompare(b.due!))
  const undated = top.filter((t) => !t.due)
  return [...dated, ...undated].flatMap((t) => [t, ...children(t.id)])
}

/** A due date in words, against the tablet's today: "Overdue", "Today", "Tomorrow", or "Wed, Dec 16". */
export function dueLabel(due: string | null, today: string, locale?: string): { text: string; overdue: boolean } | null {
  if (!due) return null
  if (due < today) return { text: 'Overdue', overdue: true }
  if (due === today) return { text: 'Today', overdue: false }
  if (due === addDays(today, 1)) return { text: 'Tomorrow', overdue: false }
  const date = new Date(`${due}T12:00:00`)
  return { text: date.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' }), overdue: false }
}

/** How long a ticked item stays, crossed out with Undo, before it leaves the list. */
export const UNDO_MS = 5000
