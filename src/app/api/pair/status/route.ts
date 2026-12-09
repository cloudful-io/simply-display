import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '@/lib/db/client'
import { claimPairing, pairingStatus, type PairingStatus } from '@/lib/db/pairing'
import { deviceCookie } from '@/lib/deviceToken'
import { appMode } from '@/lib/mode'
import { normalizePairingCode, PAIR_COOKIE } from '@/lib/pairing'
import { hashPairingNonce, isPairingNonce } from '@/lib/pairingSecrets'
import { checkLimits, clientIp, LIMITS, postgresStore, tooManyRequests } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

/**
 * The tablet checks whether its code was approved. Only the tablet holding the code's nonce gets a
 * real answer; anything else (no cookie, a bad or unknown code, someone else's code) is "expired".
 * Once approved, this response carries the tablet's device token, and the code is used up.
 */
export async function POST(request: NextRequest) {
  if (appMode() !== 'household') return new NextResponse('Not found', { status: 404 })
  const nonce = request.cookies.get(PAIR_COOKIE)?.value
  const body: unknown = await request.json().catch(() => null)
  const raw = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : ''
  const code = normalizePairingCode(raw)
  const db = await getDb()
  const limited = await checkLimits(postgresStore(db), [
    { limit: LIMITS.pairStatusPerIp, subject: clientIp(request.headers) },
    ...(code ? [{ limit: LIMITS.pairStatusPerCode, subject: code }] : []),
  ])
  if (!limited.ok) return tooManyRequests(limited.retryAfterSeconds)

  let status: PairingStatus = 'expired'
  let token: string | undefined
  if (code && isPairingNonce(nonce)) {
    status = await pairingStatus(db, code, hashPairingNonce(nonce))
    if (status === 'approved') {
      const claimed = await claimPairing(db, code, hashPairingNonce(nonce))
      if (claimed) token = claimed.token
      else status = 'expired'
    }
  }
  const response = NextResponse.json({ status }, { headers: { 'Cache-Control': 'no-store' } })
  if (token) {
    response.cookies.set(deviceCookie(token, request.nextUrl.protocol === 'https:'))
    response.cookies.delete({ name: PAIR_COOKIE, path: '/api/pair' })
  }
  return response
}
