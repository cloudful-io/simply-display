'use client'

import { MAX_CALENDARS } from '@/lib/calendarChoice'
import type { GoogleCalendarChoice } from '@/lib/googleCalendar'
import { connectCalendars, saveCalendars } from './calendarActions'
import OrderedPicker from './OrderedPicker'

/** The owner's Google calendars. The ticked ones are shown in the legend in this order, which also sets their colors. */
export default function CalendarPicker({ choices, chosen }: { choices: GoogleCalendarChoice[]; chosen: string[] }) {
  return (
    <OrderedPicker
      choices={choices.map((c) => ({ id: c.id, name: c.name, note: c.primary ? 'main calendar' : undefined }))}
      chosen={chosen}
      max={MAX_CALENDARS}
      field="calendar"
      noun="calendar"
      intro={(count) =>
        `Tick up to ${MAX_CALENDARS} calendars to show; ${count} chosen. They appear in the legend in this order, which also sets their colors.`
      }
      listLabel="Your Google calendars"
      saveLabel="Save calendars"
      save={saveCalendars}
      reconnect={connectCalendars}
    />
  )
}
