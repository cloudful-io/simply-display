import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '@/lib/db/client'
import { createPairingCode } from '@/lib/db/pairing'
import { appMode } from '@/lib/mode'
import { formatPairingCode, PAIR_COOKIE, PAIR_COOKIE_MAX_AGE } from '@/lib/pairing'
import { hashPairingNonce, isPairingNonce, newPairingNonce } from '@/lib/pairingSecrets'
import { checkLimits, clientIp, LIMITS, postgresStore, tooManyRequests } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

/** An unpaired tablet asks for a code to show. Its nonce cookie ties the code to this tablet. */
export async function POST(request: NextRequest) {
  if (appMode() !== 'household') return new NextResponse('Not found', { status: 404 })
  const existing = request.cookies.get(PAIR_COOKIE)?.value
  const db = await getDb()
  const limited = await checkLimits(postgresStore(db), [
    { limit: LIMITS.pairStartPerIp, subject: clientIp(request.headers) },
    ...(isPairingNonce(existing) ? [{ limit: LIMITS.pairStartPerTablet, subject: hashPairingNonce(existing) }] : []),
  ])
  if (!limited.ok) return tooManyRequests(limited.retryAfterSeconds)

  const nonce = isPairingNonce(existing) ? existing : newPairingNonce()
  const { code, expiresAt } = await createPairingCode(db, hashPairingNonce(nonce))

  const response = NextResponse.json(
    { code: formatPairingCode(code), expiresAt: expiresAt.toISOString() },
    { headers: { 'Cache-Control': 'no-store' } },
  )
  response.cookies.set(PAIR_COOKIE, nonce, {
    httpOnly: true,
    secure: request.nextUrl.protocol === 'https:',
    sameSite: 'strict',
    path: '/api/pair',
    maxAge: PAIR_COOKIE_MAX_AGE,
  })
  return response
}
