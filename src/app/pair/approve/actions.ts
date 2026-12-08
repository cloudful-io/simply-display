'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getDb } from '@/lib/db/client'
import { approvePairing } from '@/lib/db/pairing'
import { checkDeviceName, CODE_DIDNT_MATCH } from '@/lib/devices'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'
import { normalizePairingCode } from '@/lib/pairing'
import { checkLimits, clientIp, LIMITS, postgresStore, waitMessage } from '@/lib/rateLimit'

export interface ApproveState {
  code: string
  name: string
  errors: { code?: string; name?: string }
  /** The tablet's name once it's paired. */
  paired?: string
}

export async function approveTablet(_previous: ApproveState, data: FormData): Promise<ApproveState> {
  const typed = { code: String(data.get('code') ?? ''), name: String(data.get('name') ?? '') }
  if (appMode() !== 'household') return { ...typed, errors: { code: 'Pairing is only available in household mode.' } }
  // Set by the proxy from the owner's session; this action can't be reached without one.
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')

  const code = normalizePairingCode(typed.code)
  const db = await getDb()
  // Every attempt counts, per IP address and per code typed, so codes can't be guessed by trying many.
  const limited = await checkLimits(postgresStore(db), [
    { limit: LIMITS.approvePerIp, subject: clientIp(await headers()) },
    { limit: LIMITS.approvePerCode, subject: code ?? typed.code.trim().toUpperCase().slice(0, 16) },
  ])
  if (!limited.ok) {
    return { ...typed, errors: { code: `Too many tries. ${waitMessage(limited.retryAfterSeconds)}, then try again.` } }
  }

  const name = checkDeviceName(typed.name)
  const errors = { code: code ? undefined : CODE_DIDNT_MATCH, name: name.ok ? undefined : name.error }
  if (!code || !name.ok) return { ...typed, errors }

  const device = await approvePairing(db, householdId, { code, name: name.name })
  if (!device) return { ...typed, errors: { code: CODE_DIDNT_MATCH } }
  return { code: '', name: '', errors: {}, paired: device.name }
}
