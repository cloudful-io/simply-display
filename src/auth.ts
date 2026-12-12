/**
 * Owner sign-in with Google. Sessions are encrypted JWT cookies holding the
 * owner's household id; the first sign-in creates the household. Sign-in asks Google for `openid`
 * and `email` only. Calendar access is asked for separately, when the owner connects calendars in
 * settings, photo access when they connect Google Photos, and task access when they connect Google Tasks
 * (`connectParams`). Those sign-ins return a refresh token, which is stored encrypted.
 */
import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import { encryptSecret } from '@/lib/crypto'
import { getDb } from '@/lib/db/client'
import { signInOwner } from '@/lib/db/entry'
import { saveGoogleGrant } from '@/lib/db/households'
import { FEATURE_SCOPES, hasCalendarScopes, hasPhotosScopes, hasTasksScopes, type GoogleFeature } from '@/lib/googleScopes'

export const SESSION_MAX_AGE = 30 * 24 * 60 * 60

declare module 'next-auth/jwt' {
  interface JWT {
    householdId?: string
    ownerId?: string
  }
}

/**
 * Authorization parameters for connecting calendars, photos or tasks: that feature's scopes, added
 * to those granted before (`include_granted_scopes`), offline so Google returns a refresh token, and
 * the consent screen every time so it returns one again on reconnecting.
 */
export function connectParams(feature: GoogleFeature, email: string): Record<string, string> {
  return {
    scope: ['openid', 'email', ...FEATURE_SCOPES[feature]].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    login_hint: email,
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  secret: process.env.AUTH_SECRET,
  // Vercel sets the Host header; the callback URL is built from it.
  trustHost: true,
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: { params: { scope: 'openid email' } },
    }),
  ],
  session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE },
  pages: { signIn: '/signin', error: '/signin' },
  callbacks: {
    // Only Google accounts whose email Google has verified.
    signIn: ({ account, profile }) => account?.provider === 'google' && profile?.email_verified === true,
    async jwt({ token, account, profile }) {
      // `account` is only present at sign-in: find or create the household then, and keep it in the token.
      if (account?.provider === 'google' && account.providerAccountId && profile?.email) {
        const owner = await signInOwner(await getDb(), { googleSub: account.providerAccountId, email: profile.email })
        token.householdId = owner.householdId
        token.ownerId = owner.ownerId
        token.email = owner.email
        // Connecting calendars, photos or tasks: keep the refresh token (encrypted). Its scopes include what was
        // granted before. A plain sign-in has no refresh token and leaves the grant alone.
        const scopes = account.scope?.split(' ') ?? []
        if (account.refresh_token && (hasCalendarScopes(scopes) || hasPhotosScopes(scopes) || hasTasksScopes(scopes))) {
          await saveGoogleGrant(await getDb(), owner.householdId, { encryptedRefreshToken: encryptSecret(account.refresh_token), scopes })
        }
      }
      return token
    },
  },
}))
