import { NextResponse, type NextRequest } from 'next/server'
import { AUTH_COOKIE, authMode, tokenDigest, isValidToken } from '@/lib/auth'

export async function POST(request: NextRequest) {
  const accessToken = process.env.ACCESS_TOKEN
  if (authMode() !== 'locked' || !accessToken) {
    return new NextResponse('ACCESS_TOKEN is not set up on the server.', { status: 503 })
  }
  const form = await request.formData()
  const candidate = String(form.get('token') ?? '').slice(0, 1024)
  if (!(await isValidToken(candidate, accessToken))) {
    return NextResponse.redirect(new URL('/login?error=1', request.url), 303)
  }
  const response = NextResponse.redirect(new URL('/', request.url), 303)
  response.cookies.set(AUTH_COOKIE, await tokenDigest(accessToken), {
    httpOnly: true,
    secure: request.nextUrl.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
  })
  return response
}
