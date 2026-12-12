import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { signIn } from '@/auth'
import { BrandMark } from '@/components/Brand'
import { getDb } from '@/lib/db/client'
import { signInReturnPath } from '@/lib/gate'
import { checkLimits, clientIp, LIMITS, postgresStore } from '@/lib/rateLimit'

export const metadata: Metadata = { title: 'Sign in · Simply Display' }

// Auth.js sends people back here with ?error=… when sign-in doesn't complete.
const ERRORS: Record<string, string> = {
  AccessDenied: 'That Google account can’t sign in. Use an account with a verified email address.',
  Configuration: 'Sign-in isn’t set up correctly on the server. Try again later.',
  RateLimited: 'Too many sign-in attempts from this network. Wait a few minutes, then try again.',
}

// After an owner deletes their household (settings page).
const DELETED: Record<string, { text: string; error?: boolean }> = {
  '1': { text: 'Your household was deleted.' },
  revoked: { text: 'Your household was deleted, and its Google access was revoked.' },
  'revoke-failed': {
    text: 'Your household was deleted, but Google couldn’t be reached to revoke its access. Remove Simply Display on your Google Account permissions page.',
    error: true,
  },
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; deleted?: string }>
}) {
  // The mode comes from the server's environment at request time, not at build time.
  await connection()
  const { error, next, deleted } = await searchParams
  const deletedNotice = deleted ? DELETED[deleted] : undefined
  // Only the approval page is a place to come back to; anything else goes to the account page.
  const redirectTo = signInReturnPath(next)

  async function signInWithGoogle() {
    'use server'
    const limited = await checkLimits(postgresStore(await getDb()), [{ limit: LIMITS.signInPerIp, subject: clientIp(await headers()) }])
    if (!limited.ok) redirect('/signin?error=RateLimited')
    await signIn('google', { redirectTo })
  }

  return (
    <div className="brand-page">
      <header className="brand-bar">
        <Link className="brand-name" href="/">
          <BrandMark /> Simply Display
        </Link>
        <nav>
          <Link className="brand-pill" href="/pair">
            Pair a display
          </Link>
        </nav>
      </header>
      <main className="login signin">
        <form action={signInWithGoogle} className="signin-card">
          <BrandMark />
          <h1>Welcome to Simply Display</h1>
          <p>
            Sign in with Google to set up your household’s display: choose calendars and photos, add your family, and
            pair your tablets. The first sign-in creates your household.
          </p>
          {deletedNotice ? (
            <p className={deletedNotice.error ? 'login-error' : 'login-notice'} role="status">
              {deletedNotice.text}
              {deletedNotice.error ? (
                <>
                  {' '}
                  <a href="https://myaccount.google.com/connections">Open Google Account permissions</a>
                </>
              ) : null}
            </p>
          ) : null}
          {error ? <p className="login-error">{ERRORS[error] ?? 'Sign-in didn’t complete. Please try again.'}</p> : null}
          <button type="submit">Sign in with Google</button>
          <p className="login-legal">
            <Link href="/privacy">Privacy policy</Link> · <Link href="/terms">Terms</Link>
          </p>
        </form>
      </main>
    </div>
  )
}
