// Small line icons that take the surrounding text color.

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export function WeatherIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M8 2.5v1.5M3.2 4.7l1 1M1.5 9.5H3M12.8 4.7l-1 1" />
      <path d="M4.8 11.6a3.5 3.5 0 1 1 6.6-2.3" />
      <path d="M8.5 20.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A3 3 0 0 0 8.5 20.5z" />
    </svg>
  )
}

/** Calendar page showing the day of the month. */
export function CalendarIcon({ day, className }: { day: number; className?: string }) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="4.5" width="18" height="17" rx="3" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
      <text
        x="12"
        y="19"
        textAnchor="middle"
        fontSize="9.5"
        fontWeight="700"
        fill="currentColor"
        stroke="none"
        fontFamily="system-ui, sans-serif"
      >
        {day}
      </text>
    </svg>
  )
}

export function SearchIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
    </svg>
  )
}

export function LocationIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

export function ThermometerIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z" />
      <path d="M12 9v7" />
    </svg>
  )
}

export function DropletIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11z" />
    </svg>
  )
}

export function WindIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M3 8h10.5a2.5 2.5 0 1 0-2.5-2.5" />
      <path d="M3 12h15.5a2.5 2.5 0 1 1-2.5 2.5" />
      <path d="M3 16h7" />
    </svg>
  )
}

export function CloseIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function TableIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />
    </svg>
  )
}

export function ChartIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M4 4v16h16" />
      <path d="M7.5 15l4-4.5 3 2.5 5-6" />
    </svg>
  )
}

export function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M15 5l-7 7 7 7" />
    </svg>
  )
}

export function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M9 5l7 7-7 7" />
    </svg>
  )
}

export function ClockIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}

export function RepeatIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19l-3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5l3 3" />
    </svg>
  )
}

export function VideoIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="6.5" width="12.5" height="11" rx="2.5" />
      <path d="M15.5 10.5l5-3v9l-5-3z" />
    </svg>
  )
}

export function PersonIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  )
}

export function PeopleIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 5.8a3 3 0 0 1 0 5.4M17 14.3a5.5 5.5 0 0 1 3.5 4.7" />
    </svg>
  )
}

export function NotesIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M5 4.5h14M5 9.5h14M5 14.5h14M5 19.5h9" />
    </svg>
  )
}

/** Framed landscape: a photo. */
export function PhotosIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="9" cy="9.5" r="1.8" />
      <path d="M3.5 17.5l5-5 4 4 2.5-2.5 5.5 5.5" />
    </svg>
  )
}

/** Bell: a reminder. */
export function BellIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
      <path d="M10 21a2.2 2.2 0 0 0 4 0" />
    </svg>
  )
}

/** A checklist: the display's lists. */
export function ChecklistIcon({ className }: { className?: string }) {
  return (
    <svg {...base} className={className}>
      <path d="M4 6.5l1.5 1.5L8.5 5M4 12.5l1.5 1.5 3-3M4 18.5l1.5 1.5 3-3" />
      <path d="M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5" />
    </svg>
  )
}
