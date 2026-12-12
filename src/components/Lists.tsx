'use client'

import { useEffect, useRef, useState } from 'react'
import type { MemberBadge } from '@/lib/family'
import type { ListTask } from '@/lib/googleTasks'
import type { ListsView, LoadedList } from '@/lib/householdLists'
import { dayKey } from '@/lib/dates'
import { dueLabel, orderTasks, UNDO_MS } from '@/lib/lists'
import { postJson } from './hooks'
import { ChecklistIcon } from './icons'
import MemberBadges from './MemberBadges'

interface Props {
  view: ListsView
  /** The latest refresh failed; the lists shown are the last good ones. */
  error: string | null
  /** Only ever true for the owner: Google access needs reconnecting. */
  reconnect: boolean
  members: MemberBadge[]
  /** True for the tap that woke the dashboard, which must not also tick anything. */
  isWakingTap: () => boolean
}

/** After Undo's few seconds, an item stays hidden this long, until refreshes stop showing it open. */
const HIDE_MS = 2 * 60 * 1000

const without = (record: Record<string, true>, key: string) => {
  const next = { ...record }
  delete next[key]
  return next
}

/**
 * The household's chosen Google Tasks lists, one card each. Tapping an item ticks it off in Google Tasks:
 * it's crossed out with Undo for a few seconds, then leaves the list.
 */
export default function Lists({ view, error, reconnect, members, isWakingTap }: Props) {
  // Ticked items still showing Undo, and items that have left the list (until refreshes catch up).
  const [ticked, setTicked] = useState<Record<string, true>>({})
  const [hidden, setHidden] = useState<Record<string, true>>({})
  const [message, setMessage] = useState<string | null>(null)
  const timers = useRef(new Map<string, number>())
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((id) => window.clearTimeout(id))
  }, [])

  const forget = (taskId: string) => {
    window.clearTimeout(timers.current.get(taskId))
    timers.current.delete(taskId)
    setTicked((t) => without(t, taskId))
  }

  const tick = (list: LoadedList, task: ListTask) => {
    if (isWakingTap() || ticked[task.id]) return
    setMessage(null)
    setTicked((t) => ({ ...t, [task.id]: true }))
    timers.current.set(
      task.id,
      window.setTimeout(() => {
        forget(task.id)
        setHidden((h) => ({ ...h, [task.id]: true }))
        window.setTimeout(() => setHidden((h) => without(h, task.id)), HIDE_MS)
      }, UNDO_MS),
    )
    postJson('/api/lists/status', { listId: list.id, taskId: task.id, completed: true }).catch((e: Error) => {
      forget(task.id)
      setHidden((h) => without(h, task.id))
      setMessage(`Couldn’t tick off “${task.title}”: ${e.message}`)
    })
  }

  const undo = (list: LoadedList, task: ListTask) => {
    forget(task.id)
    postJson('/api/lists/status', { listId: list.id, taskId: task.id, completed: false }).catch(() =>
      setMessage(`Couldn’t undo “${task.title}”. It’s marked done in Google Tasks.`),
    )
  }

  const today = dayKey(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone)
  const shown = (task: ListTask) => !hidden[task.id]

  return (
    <div className="lists">
      {view.lists.map((list) => {
        const tasks = orderTasks(list.tasks).filter(shown)
        return (
          <section key={list.id} className="list-card card" aria-label={list.name}>
            <h2 className="card-title">
              <ChecklistIcon className="card-icon" />
              {list.name}
              {list.ok && tasks.length ? <span className="muted">{tasks.length}</span> : null}
            </h2>
            {!list.ok ? (
              <p className="muted">This list didn’t load. It will try again shortly.</p>
            ) : tasks.length === 0 ? (
              <p className="muted">Nothing on this list</p>
            ) : (
              <ul>
                {tasks.map((task) => {
                  const done = Boolean(ticked[task.id])
                  const due = dueLabel(task.due, today)
                  return (
                    <li key={task.id} className={[task.parent ? 'is-sub' : '', done ? 'is-done' : ''].join(' ').trim() || undefined}>
                      <label className="list-item">
                        <input type="checkbox" checked={done} disabled={done} onChange={() => tick(list, task)} />
                        <span className="list-text">
                          <span className="list-title">
                            <MemberBadges indexes={task.members} members={members} />
                            {task.title}
                          </span>
                          {task.notes ? <span className="list-notes">{task.notes.split('\n')[0]}</span> : null}
                        </span>
                        {due && !done ? <span className={due.overdue ? 'list-due is-overdue' : 'list-due'}>{due.text}</span> : null}
                      </label>
                      {done ? (
                        <button type="button" className="chip" onClick={() => undo(list, task)}>
                          Undo
                        </button>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
      {message ? (
        <div className="stale" role="status">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="stale">
          Lists may be out of date
          {reconnect ? (
            <>
              {' · '}
              <a href="/settings#lists">Reconnect Google</a>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
