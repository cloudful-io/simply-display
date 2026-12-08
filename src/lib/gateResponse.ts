import { getToken } from 'next-auth/jwt'
import { NextResponse, type NextRequest } from 'next/server'
import { isUuid } from './db/sql'
import { HOUSEHOLD_HEADER, type GateDecision } from './gate'

/** The household in the owner's Auth.js session cookie, if it's present, intact and unexpired. */
export async function ownerHouseholdId(request: NextRequest): Promise<string | null> {
  try {
    const token = await getToken({
      req: request,
      secret: process.env.AUTH_SECRET!,
      secureCookie: request.nextUrl.protocol === 'https:',
    })
    const id = token?.householdId
    return typeof id === 'string' && isUuid(id) ? id : null
  } catch {
    return null
  }
}

export function respond(request: NextRequest, decision: GateDecision): NextResponse {
  switch (decision.action) {
    case 'allow': {
      // Only the proxy says which household a request is for: drop whatever the browser sent.
      const headers = new Headers(request.headers)
      headers.delete(HOUSEHOLD_HEADER)
      if (decision.householdId) headers.set(HOUSEHOLD_HEADER, decision.householdId)
      return NextResponse.next({ request: { headers } })
    }
    case 'redirect': {
      const url = new URL(decision.to, request.url)
      if (decision.returnHere) url.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search)
      return NextResponse.redirect(url)
    }
    case 'unauthorized':
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    case 'not-found':
      return new NextResponse('Not found', { status: 404 })
    case 'unavailable':
      return new NextResponse(decision.message, { status: 503 })
  }
}
