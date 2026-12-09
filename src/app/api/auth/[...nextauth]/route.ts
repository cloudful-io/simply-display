import type { NextRequest } from 'next/server'
import { handlers } from '@/auth'
import { getDb } from '@/lib/db/client'
import { appMode } from '@/lib/mode'
import { checkLimits, clientIp, LIMITS, postgresStore, tooManyRequests } from '@/lib/rateLimit'

// Auth.js routes (sign-in, callback, sign-out, session). They exist only in household mode; the
// proxy already answers 404 in single-household mode, and these do too. Each IP address gets a
// limited number of requests to them.
const notFound = () => new Response('Not found', { status: 404 })

async function limited(request: NextRequest): Promise<Response | null> {
  const result = await checkLimits(postgresStore(await getDb()), [{ limit: LIMITS.authRoutesPerIp, subject: clientIp(request.headers) }])
  return result.ok ? null : tooManyRequests(result.retryAfterSeconds)
}

export async function GET(request: NextRequest) {
  if (appMode() !== 'household') return notFound()
  return (await limited(request)) ?? handlers.GET(request)
}

export async function POST(request: NextRequest) {
  if (appMode() !== 'household') return notFound()
  return (await limited(request)) ?? handlers.POST(request)
}
