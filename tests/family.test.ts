import { describe, expect, it } from 'vitest'
import { extractMemberTags, memberBadges, parseFamilyMembers } from '@/lib/family'
import { listNames } from '@/components/MemberBadges'

const family = parseFamilyMembers('Mia, Leo, Dad=Will|Daddy, Mom')

describe('FAMILY_MEMBERS', () => {
  it('reads names and nicknames, skipping duplicates and anything that is not one word', () => {
    expect(family.map((m) => [m.name, m.aliases])).toEqual([
      ['Mia', ['mia']],
      ['Leo', ['leo']],
      ['Dad', ['dad', 'will', 'daddy']],
      ['Mom', ['mom']],
    ])
    expect(parseFamilyMembers('Mia, mia, Big Sis, , Leo=Mia').map((m) => [m.name, m.aliases])).toEqual([
      ['Mia', ['mia']],
      ['Leo', ['leo']],
    ])
    expect(parseFamilyMembers(undefined)).toEqual([])
  })

  it('uses initials, with two letters where members share one', () => {
    expect(memberBadges(family).map((b) => b.label)).toEqual(['Mi', 'L', 'D', 'Mo'])
  })
})

describe('extractMemberTags', () => {
  const tags = (text: string) => extractMemberTags(text, family)

  it('finds tags in any case, including nicknames and possessives, in member order', () => {
    expect(tags('@leo @MIA').members).toEqual([0, 1])
    expect(tags("Bring @Will's tools").members).toEqual([2])
  })

  it('removes lines that are only tags and keeps other notes', () => {
    expect(tags('@Mia, @Leo and @Dad\n\nBring cleats\n\nField 3')).toEqual({ members: [0, 1, 2], text: 'Bring cleats\n\nField 3' })
  })

  it('keeps the word when a tag sits inside a sentence', () => {
    expect(tags("Pick up @Mia after @Leo's practice")).toEqual({ members: [0, 1], text: "Pick up Mia after Leo's practice" })
  })

  it('ignores email addresses and unknown tags', () => {
    expect(tags('Email mia@school.org or @Grandma')).toEqual({ members: [], text: 'Email mia@school.org or @Grandma' })
    expect(tags('@Grandma @Mia').text).toBe('@Grandma Mia')
  })

  it('does nothing without members configured', () => {
    expect(extractMemberTags('@Mia', [])).toEqual({ members: [], text: '@Mia' })
  })

  it('lists names for screen readers', () => {
    expect([listNames(['Mia']), listNames(['Mia', 'Leo']), listNames(['Mia', 'Leo', 'Dad'])]).toEqual(['Mia', 'Mia and Leo', 'Mia, Leo and Dad'])
  })
})
