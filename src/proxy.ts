import { NextResponse, type NextRequest } from 'next/server'
import { AUTH_COOKIE, authMode, isPublicPath, isValidCookie, MIN_TOKEN_LENGTH } from '@/lib/auth'

export async function proxy(request: NextRequest) {
  if (isPublicPath(request.nextUrl.pathname)) return NextResponse.next()
  const mode = authMode()
  if (mode === 'open') return NextResponse.next()
  if (mode === 'misconfigured') {
    return new NextResponse(
      `ACCESS_TOKEN is missing, too short (under ${MIN_TOKEN_LENGTH} characters) or the example placeholder.`,
      { status: 503 },
    )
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
  // Every request except Next.js build assets; public pages are listed exactly in isPublicPath.
  matcher: ['/((?!_next/static/|_next/image).*)'],
}
