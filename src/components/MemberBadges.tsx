import type { MemberBadge } from '@/lib/family'

// Dark-mode categorical slots, validated against the card surface (CVD and contrast checks pass).
// The letters are dark: at least 5.3:1 on every colour.
const MEMBER_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef']

export function memberColor(index: number): string {
  return MEMBER_COLORS[index % MEMBER_COLORS.length]
}

/** Initial badges for the members an event is tagged with. */
export default function MemberBadges({ indexes, members }: { indexes: number[]; members: MemberBadge[] }) {
  const shown = indexes.filter((i) => members[i])
  if (shown.length === 0) return null
  return (
    <span className="member-badges" role="img" aria-label={`For ${listNames(shown.map((i) => members[i].name))}`}>
      {shown.map((i) => (
        <span key={i} className="member-badge" style={{ background: memberColor(i) }} aria-hidden>
          {members[i].label}
        </span>
      ))}
    </span>
  )
}

/** "Mia", "Mia and Leo", "Mia, Leo and Dad". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
