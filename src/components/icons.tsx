// Small line icons that take the surrounding text colour.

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
