import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '@/lib/db/client'
import { GoogleAccessError } from '@/lib/googleCalendar'
import { currentHouseholdId, currentViewer } from '@/lib/household'
import { setHouseholdTaskStatus } from '@/lib/householdLists'
import { checkLimits, clientIp, LIMITS, postgresStore, tooManyRequests } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
// Google's list and task ids are short base64-like strings.
const GOOGLE_ID = /^[A-Za-z0-9_-]{1,200}$/

/** Only the display's own page may tick items: a request started by another site is refused. */
function fromThisSite(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  return origin !== null && origin === request.nextUrl.origin
}

/**
 * Marks an item on one of the household's chosen lists done (`completed: true`), or open again for Undo.
 * For the owner and paired tablets. It changes the task's status and nothing else.
 */
export async function POST(request: NextRequest) {
  if (!fromThisSite(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: NO_STORE })
  const householdId = await currentHouseholdId()
  if (!householdId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })

  const body: unknown = await request.json().catch(() => null)
  const { listId, taskId, completed } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (typeof listId !== 'string' || !GOOGLE_ID.test(listId) || typeof taskId !== 'string' || !GOOGLE_ID.test(taskId) || typeof completed !== 'boolean') {
    return NextResponse.json({ error: 'Expected { listId, taskId, completed }' }, { status: 400, headers: NO_STORE })
  }

  const db = await getDb()
  const limited = await checkLimits(postgresStore(db), [
    { limit: LIMITS.taskStatusPerHousehold, subject: householdId },
    { limit: LIMITS.taskStatusPerIp, subject: clientIp(request.headers) },
  ])
  if (!limited.ok) return tooManyRequests(limited.retryAfterSeconds)

  try {
    const result = await setHouseholdTaskStatus(db, householdId, { listId, taskId, completed })
    if (!result.ok) return NextResponse.json({ error: 'That item is no longer on the list.' }, { status: 404, headers: NO_STORE })
    return NextResponse.json({ ok: true }, { headers: NO_STORE })
  } catch (error) {
    if (error instanceof GoogleAccessError) {
      console.warn('list status: Google access stopped working:', error.message)
      const owner = (await currentViewer()) === 'owner'
      return NextResponse.json(
        owner ? { error: 'Google access has stopped working.', reconnect: true } : { error: 'Couldn’t reach Google Tasks.' },
        { status: 502, headers: NO_STORE },
      )
    }
    console.error('list status:', error)
    return NextResponse.json({ error: 'Couldn’t reach Google Tasks.' }, { status: 502, headers: NO_STORE })
  }
}
