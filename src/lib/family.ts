/** A family member events can be tagged with, from the household's settings. */
export interface FamilyMember {
  name: string
  /** Lowercase words that count as this member's tag: the name plus any nicknames. */
  aliases: string[]
}

/** What the browser needs: the name and the short label shown in the badge. */
export interface MemberBadge {
  name: string
  label: string
}

export const MAX_MEMBERS = 12
export const WORD = /^[\p{L}\p{N}_-]+$/u

/**
 * "Mia, Leo, Dad=Will|Daddy" → Mia, Leo, and Dad (who also answers to @Will and @Daddy).
 * Names and nicknames are single words; anything else is ignored.
 */
export function parseFamilyMembers(raw: string | undefined): FamilyMember[] {
  const members: FamilyMember[] = []
  const taken = new Set<string>()
  for (const entry of (raw ?? '').split(',')) {
    const [namePart, aliasPart = ''] = entry.split('=')
    const name = namePart.trim()
    if (!WORD.test(name) || taken.has(name.toLowerCase())) continue
    const aliases = [name, ...aliasPart.split('|')]
      .map((a) => a.trim().toLowerCase())
      .filter((a) => WORD.test(a) && !taken.has(a))
    for (const a of aliases) taken.add(a)
    members.push({ name, aliases: [...new Set(aliases)] })
    if (members.length === MAX_MEMBERS) break
  }
  return members
}

/** Initials for the badges; two letters where members share a first letter (Mia, Mom → Mi, Mo). */
export function memberBadges(members: FamilyMember[]): MemberBadge[] {
  const first = (m: FamilyMember) => m.name.slice(0, 1).toUpperCase()
  return members.map((m) => {
    const clash = members.filter((o) => first(o) === first(m)).length > 1
    return { name: m.name, label: clash ? first(m) + m.name.slice(1, 2).toLowerCase() : first(m) }
  })
}

// "@name" at the start of a word, so an email address like mia@school.org isn't a tag.
// A possessive ("@Mia's") still counts.
const TAG = /(^|[^\p{L}\p{N}_@.-])@([\p{L}\p{N}_-]+)(['’]s(?![\p{L}\p{N}]))?/gu

/**
 * Find @ tags naming family members in `text`. Returns the members' indexes (in the household's members
 * order) and the text to show: a line holding only tags is removed, and a tag inside a sentence
 * keeps its word without the @ ("Pick up @Mia" → "Pick up Mia"). Unknown tags are left as they are.
 */
export function extractMemberTags(text: string, members: FamilyMember[]): { members: number[]; text: string } {
  if (members.length === 0 || !text.includes('@')) return { members: [], text }
  const found = new Set<number>()
  const memberOf = (word: string) => members.findIndex((m) => m.aliases.includes(word.toLowerCase()))
  const lines = text.split('\n').map((line) => {
    let tagged = false
    const plain = line.replace(TAG, (match, before: string, word: string, possessive = '') => {
      const index = memberOf(word)
      if (index === -1) return match
      found.add(index)
      tagged = true
      return `${before}${word}${possessive}`
    })
    if (!tagged) return line
    // What's left once known tags, separators and "and" are gone; nothing means the line was just tags.
    const rest = line
      .replace(TAG, (match, before: string, word: string) => (memberOf(word) === -1 ? match : before))
      .replace(/\band\b/gi, '')
      .replace(/[\s,;&+/]/g, '')
    return rest === '' ? null : plain
  })
  if (found.size === 0) return { members: [], text }
  const cleaned = lines
    .filter((line): line is string => line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { members: [...found].sort((a, b) => a - b), text: cleaned }
}
