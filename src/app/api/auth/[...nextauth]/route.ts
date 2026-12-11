import type { NextRequest } from 'next/server'
import { handlers } from '@/auth'
import { getDb } from '@/lib/db/client'
import { checkLimits, clientIp, LIMITS, postgresStore, tooManyRequests } from '@/lib/rateLimit'

// Auth.js routes (sign-in, callback, sign-out, session). Each IP address gets a limited number of
// requests to them.

async function limited(request: NextRequest): Promise<Response | null> {
  const result = await checkLimits(postgresStore(await getDb()), [{ limit: LIMITS.authRoutesPerIp, subject: clientIp(request.headers) }])
  return result.ok ? null : tooManyRequests(result.retryAfterSeconds)
}

export async function GET(request: NextRequest) {
  return (await limited(request)) ?? handlers.GET(request)
}

export async function POST(request: NextRequest) {
  return (await limited(request)) ?? handlers.POST(request)
}
