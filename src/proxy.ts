import type { NextRequest } from 'next/server'
import { AUTH_COOKIE, authMode, isValidCookie } from '@/lib/auth'
import { householdConfigProblem, householdGate, singleHouseholdGate, type GateDecision } from '@/lib/gate'
import { ownerHouseholdId, respond } from '@/lib/gateResponse'
import { appMode } from '@/lib/mode'

export async function proxy(request: NextRequest) {
  return respond(request, await decide(request))
}

async function decide(request: NextRequest): Promise<GateDecision> {
  const { pathname } = request.nextUrl
  if (appMode() === 'single') {
    const mode = authMode()
    const tokenValid = mode === 'locked' && (await isValidCookie(request.cookies.get(AUTH_COOKIE)?.value, process.env.ACCESS_TOKEN!))
    return singleHouseholdGate({ pathname, authMode: mode, tokenValid })
  }
  const configProblem = householdConfigProblem()
  return householdGate({ pathname, configProblem, householdId: configProblem ? null : await ownerHouseholdId(request) })
}

export const config = {
  // Every request except Next.js build assets; public pages are listed exactly in src/lib/gate.ts and src/lib/auth.ts.
  matcher: ['/((?!_next/static/|_next/image).*)'],
}
