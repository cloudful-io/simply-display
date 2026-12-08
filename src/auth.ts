/**
 * Owner sign-in with Google (household mode only). Sessions are encrypted JWT cookies holding the
 * owner's household id; the first sign-in creates the household. Asks Google for `openid` and
 * `email` only. Calendar and photo access come later, with their own consent.
 */
import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import { getDb } from '@/lib/db/client'
import { signInOwner } from '@/lib/db/entry'

export const SESSION_MAX_AGE = 30 * 24 * 60 * 60

declare module 'next-auth/jwt' {
  interface JWT {
    householdId?: string
    ownerId?: string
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
      }
      return token
    },
  },
}))
