'use client'

import type { GoogleTaskListChoice } from '@/lib/googleTasks'
import { MAX_TASK_LISTS } from '@/lib/taskListChoice'
import OrderedPicker from './OrderedPicker'
import { connectTasks, saveTaskLists } from './taskListActions'

/** The owner's Google Tasks lists. The ticked ones are shown on the display in this order. */
export default function TaskListPicker({ choices, chosen }: { choices: GoogleTaskListChoice[]; chosen: string[] }) {
  return (
    <OrderedPicker
      choices={choices}
      chosen={chosen}
      max={MAX_TASK_LISTS}
      field="tasklist"
      noun="list"
      intro={(count) => `Tick up to ${MAX_TASK_LISTS} lists to show; ${count} chosen. The display shows them in this order.`}
      listLabel="Your Google Tasks lists"
      saveLabel="Save lists"
      save={saveTaskLists}
      reconnect={connectTasks}
    />
  )
}
