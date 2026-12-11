import type { NextRequest } from 'next/server'
import { AUTH_COOKIE, authMode, isValidCookie } from '@/lib/auth'
import { getDb } from '@/lib/db/client'
import { authenticateDevice, type DeviceRequest } from '@/lib/db/entry'
import { DEVICE_COOKIE, deviceCookie, isDeviceToken } from '@/lib/deviceToken'
import { householdConfigProblem, householdGate, singleHouseholdGate, type GateDecision } from '@/lib/gate'
import { ownerHouseholdId, respond } from '@/lib/gateResponse'
import { appMode } from '@/lib/mode'

export async function proxy(request: NextRequest) {
  if (appMode() === 'single') {
    const mode = authMode()
    const tokenValid = mode === 'locked' && (await isValidCookie(request.cookies.get(AUTH_COOKIE)?.value, process.env.ACCESS_TOKEN!))
    return respond(request, singleHouseholdGate({ pathname: request.nextUrl.pathname, authMode: mode, tokenValid }))
  }

  const { decision, device, staleDevice } = await household(request)
  const response = respond(request, decision)
  // A rotated token goes back with this response; a token that no longer works is cleared, so the
  // tablet shows the pairing screen instead of sending it again.
  if (device?.newToken) response.cookies.set(deviceCookie(device.newToken, request.nextUrl.protocol === 'https:'))
  else if (staleDevice) response.cookies.delete(DEVICE_COOKIE)
  return response
}

async function household(request: NextRequest): Promise<{ decision: GateDecision; device?: DeviceRequest; staleDevice?: boolean }> {
  const pathname = request.nextUrl.pathname
  const configProblem = householdConfigProblem()
  if (configProblem) return { decision: householdGate({ pathname, configProblem, householdId: null }) }

  const householdId = await ownerHouseholdId(request)
  const token = request.cookies.get(DEVICE_COOKIE)?.value
  let device: DeviceRequest | undefined
  let staleDevice = false
  // An owner's session wins; a tablet's token is only looked up without one.
  if (!householdId && token !== undefined) {
    if (!isDeviceToken(token)) staleDevice = true
    else {
      try {
        device = (await authenticateDevice(await getDb(), token)) ?? undefined
      } catch {
        return { decision: { action: 'unavailable', message: 'The database is unavailable. Try again shortly.' } }
      }
      staleDevice = !device
    }
  }
  return {
    decision: householdGate({ pathname, configProblem, householdId, deviceHouseholdId: device?.householdId ?? null }),
    device,
    staleDevice,
  }
}

export const config = {
  // Every request except Next.js build assets; public pages are listed exactly in src/lib/gate.ts and src/lib/auth.ts.
  // _vercel/: Vercel's own paths (Web Analytics' script and endpoint), answered by Vercel, not the app.
  matcher: ['/((?!_next/static/|_next/image|_vercel/).*)'],
}
