'use client'

import { useEffect, useRef } from 'react'
import type { Attendee, CalendarEvent } from '@/lib/calendar'
import { formatEventWhen, formatReminder, sortGuests, summarizeGuests } from '@/lib/eventFormat'
import { BellIcon, ClockIcon, CloseIcon, LocationIcon, NotesIcon, PeopleIcon, PersonIcon, RepeatIcon, VideoIcon } from './icons'
import MemberBadges, { listNames } from './MemberBadges'
import type { MemberBadge } from '@/lib/family'

const COLORS = ['#60a5fa', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#f87171']

export function calendarColor(index: number): string {
  return COLORS[index % COLORS.length]
}

const STATUS_LABEL: Record<Attendee['status'], string> = {
  accepted: 'Going',
  tentative: 'Maybe',
  'needs-action': 'Awaiting reply',
  declined: 'Not going',
}
const STATUS_MARK: Record<Attendee['status'], string> = {
  accepted: '✓',
  tentative: '?',
  'needs-action': '…',
  declined: '✕',
}

interface Props {
  event: CalendarEvent
  /** The household's family members, for the event's member tags. */
  members: MemberBadge[]
  onClose: () => void
}

export default function EventDetail({ event, members, onClose }: Props) {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  // Runs once: the parent re-renders every second (clock), so this must not depend on onClose.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const guests = sortGuests(event.attendees)
  const guestSummary = summarizeGuests(event.attendees)
  // Shown as text only: following a link would take the tablet away from the display.
  const conference = event.conference.replace(/^https:\/\//, '')

  return (
    <div className="overlay-backdrop" onClick={onClose}>
      <div className="event-detail" role="dialog" aria-label={event.title} onClick={(e) => e.stopPropagation()}>
        <header className="event-detail-header">
          <span className="event-detail-calendar">
            <span className="event-dot" style={{ background: calendarColor(event.calendarIndex) }} />
            {event.calendar}
          </span>
          <button type="button" className="icon-button" aria-label="Close" title="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <h2>{event.title}</h2>
        {event.members.some((i) => members[i]) ? (
          <p className="event-members">
            <MemberBadges indexes={event.members} members={members} />
            For {listNames(event.members.filter((i) => members[i]).map((i) => members[i].name))}
          </p>
        ) : null}

        <dl className="event-facts">
          <div>
            <dt>
              <ClockIcon />
              <span className="sr-only">When</span>
            </dt>
            <dd>
              {formatEventWhen(event)}
              {event.recurring ? (
                <span className="event-sub">
                  <RepeatIcon /> Repeats
                </span>
              ) : null}
            </dd>
          </div>
          {event.reminders.length > 0 ? (
            <div>
              <dt>
                <BellIcon />
                <span className="sr-only">Reminders</span>
              </dt>
              <dd>
                {event.reminders.length === 1 ? 'Reminder: ' : 'Reminders: '}
                {event.reminders.map((r) => formatReminder(r, event)).join(' · ')}
              </dd>
            </div>
          ) : null}
          {event.location ? (
            <div>
              <dt>
                <LocationIcon />
                <span className="sr-only">Where</span>
              </dt>
              <dd>{event.location}</dd>
            </div>
          ) : null}
          {conference ? (
            <div>
              <dt>
                <VideoIcon />
                <span className="sr-only">Video call</span>
              </dt>
              <dd>{conference}</dd>
            </div>
          ) : null}
          {event.organizer ? (
            <div>
              <dt>
                <PersonIcon />
                <span className="sr-only">Organizer</span>
              </dt>
              <dd>Organized by {event.organizer}</dd>
            </div>
          ) : null}
          {guests.length > 0 ? (
            <div>
              <dt>
                <PeopleIcon />
                <span className="sr-only">Guests</span>
              </dt>
              <dd>
                {guestSummary}
                <ul className="event-guests">
                  {guests.map((g, i) => (
                    <li key={`${g.name}-${i}`} className={`guest-${g.status}`}>
                      <span className="guest-mark" aria-hidden>
                        {STATUS_MARK[g.status]}
                      </span>
                      <span>{g.name}</span>
                      <span className="muted">{STATUS_LABEL[g.status]}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : null}
          {event.description ? (
            <div>
              <dt>
                <NotesIcon />
                <span className="sr-only">Notes</span>
              </dt>
              <dd className="event-notes">{event.description}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    </div>
  )
}
