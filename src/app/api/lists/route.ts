import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db/client'
import { GoogleAccessError } from '@/lib/googleCalendar'
import { currentHouseholdId, currentViewer } from '@/lib/household'
import { currentFamilyMembers } from '@/lib/householdConfig'
import { householdListsView } from '@/lib/householdLists'

export const dynamic = 'force-dynamic'

const COULD_NOT_LOAD = { error: 'Could not load lists.' }

/** The household's chosen Google Tasks lists, for its owner and paired tablets. Shows whatever loaded; fails only when no list did. */
export async function GET() {
  const householdId = await currentHouseholdId()
  if (!householdId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const view = await householdListsView(await getDb(), householdId, { family: await currentFamilyMembers() })
    if (view.lists.length > 0 && !view.lists.some((l) => l.ok)) return NextResponse.json(COULD_NOT_LOAD, { status: 502 })
    return NextResponse.json(view)
  } catch (error) {
    if (error instanceof GoogleAccessError) {
      console.warn('lists: Google access stopped working:', error.message)
      // Only the owner can fix it, so only the owner is told how; a tablet keeps its last good lists.
      const body = (await currentViewer()) === 'owner' ? { error: 'Google access has stopped working.', reconnect: true } : COULD_NOT_LOAD
      return NextResponse.json(body, { status: 502 })
    }
    console.error('lists:', error)
    return NextResponse.json(COULD_NOT_LOAD, { status: 502 })
  }
}
