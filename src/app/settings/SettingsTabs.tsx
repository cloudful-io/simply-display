'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface SettingsTab {
  /** Also the page's hash (/settings#photos), so links and Google's return land on the right tab. */
  id: string
  label: string
  /** Shown beside the label when the tab needs attention, such as a broken Google connection. */
  alert?: boolean
  content: ReactNode
}

/**
 * The settings page's tabs. Every panel stays rendered (hidden when not chosen), so a half-filled
 * form or a photo copy in progress carries on while another tab is open.
 */
export default function SettingsTabs({ tabs }: { tabs: SettingsTab[] }) {
  const [current, setCurrent] = useState(tabs[0].id)
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})

  // Open the tab the hash names, now and when it changes (a link to /settings#calendars).
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1)
      if (tabs.some((t) => t.id === id)) setCurrent(id)
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [tabs])

  const choose = (id: string, focus = false) => {
    setCurrent(id)
    // replaceState: switching tabs shouldn't fill the back button's history.
    window.history.replaceState(null, '', `#${id}`)
    if (focus) buttons.current[id]?.focus()
  }

  // Arrow keys, Home and End move between tabs (the ARIA tabs pattern).
  const onKeyDown = (event: KeyboardEvent) => {
    const index = tabs.findIndex((t) => t.id === current)
    const next =
      event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
      : -1
    if (next < 0) return
    event.preventDefault()
    choose(tabs[next].id, true)
  }

  return (
    <>
      <div className="settings-tabs" role="tablist" aria-label="Settings" onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => {
              buttons.current[tab.id] = el
            }}
            type="button"
            role="tab"
            id={`${tab.id}-tab`}
            aria-controls={tab.id}
            aria-selected={tab.id === current}
            tabIndex={tab.id === current ? 0 : -1}
            onClick={() => choose(tab.id)}
          >
            {tab.label}
            {tab.alert ? (
              <span className="settings-tab-alert" role="img" aria-label="needs attention">
                !
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <section key={tab.id} id={tab.id} role="tabpanel" aria-labelledby={`${tab.id}-tab`} hidden={tab.id !== current} className="settings-panel">
          {tab.content}
        </section>
      ))}
    </>
  )
}
