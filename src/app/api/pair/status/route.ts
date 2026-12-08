import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '@/lib/db/client'
import { pairingStatus, type PairingStatus } from '@/lib/db/pairing'
import { appMode } from '@/lib/mode'
import { normalizePairingCode, PAIR_COOKIE } from '@/lib/pairing'
import { hashPairingNonce, isPairingNonce } from '@/lib/pairingSecrets'

export const dynamic = 'force-dynamic'

/**
 * The tablet checks whether its code was approved. Only the tablet holding the code's nonce gets a
 * real answer; anything else (no cookie, a bad or unknown code, someone else's code) is "expired".
 */
export async function POST(request: NextRequest) {
  if (appMode() !== 'household') return new NextResponse('Not found', { status: 404 })
  const nonce = request.cookies.get(PAIR_COOKIE)?.value
  const body: unknown = await request.json().catch(() => null)
  const raw = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : ''
  const code = normalizePairingCode(raw)

  let status: PairingStatus = 'expired'
  if (code && isPairingNonce(nonce)) status = await pairingStatus(await getDb(), code, hashPairingNonce(nonce))
  return NextResponse.json({ status }, { headers: { 'Cache-Control': 'no-store' } })
}
