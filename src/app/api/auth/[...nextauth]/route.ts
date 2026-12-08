import type { NextRequest } from 'next/server'
import { handlers } from '@/auth'
import { appMode } from '@/lib/mode'

// Auth.js routes (sign-in, callback, sign-out, session). They exist only in household mode; the
// proxy already answers 404 in single-household mode, and these do too.
const notFound = () => new Response('Not found', { status: 404 })

export function GET(request: NextRequest) {
  return appMode() === 'household' ? handlers.GET(request) : notFound()
}

export function POST(request: NextRequest) {
  return appMode() === 'household' ? handlers.POST(request) : notFound()
}
