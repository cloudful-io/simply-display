import { NextResponse, type NextRequest } from 'next/server'
import { AUTH_COOKIE, authMode, isValidCookie } from '@/lib/auth'

export async function proxy(request: NextRequest) {
  const mode = authMode()
  if (mode === 'open') return NextResponse.next()
  if (mode === 'misconfigured') {
    return new NextResponse('ACCESS_TOKEN is not set on the server.', { status: 503 })
  }
  if (await isValidCookie(request.cookies.get(AUTH_COOKIE)?.value, process.env.ACCESS_TOKEN!)) {
    return NextResponse.next()
  }
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return NextResponse.redirect(new URL('/login', request.url))
}

export const config = {
  // Everything except the login page/endpoint and static assets.
  matcher: ['/((?!login|api/login|_next/static|_next/image|favicon.ico|manifest.webmanifest|icon.svg).*)'],
}
