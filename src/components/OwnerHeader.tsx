import Link from 'next/link'
import { signOut } from '@/auth'
import { BrandMark } from './Brand'

export type OwnerPage = 'household' | 'settings' | 'devices' | 'pair'

const LINKS: { page: OwnerPage; href: string; label: string }[] = [
  { page: 'household', href: '/account', label: 'Household' },
  { page: 'settings', href: '/settings', label: 'Settings' },
  { page: 'devices', href: '/devices', label: 'Devices' },
]

/** The header on the owner's pages: the brand, their navigation, Pair a tablet and Sign out. */
export default function OwnerHeader({ current }: { current: OwnerPage }) {
  async function signOutOwner() {
    'use server'
    await signOut({ redirectTo: '/signin' })
  }

  return (
    <header className="brand-bar owner-bar">
      <Link className="brand-name" href="/account">
        <BrandMark /> Simply Display
      </Link>
      <nav aria-label="Household">
        {LINKS.map((l) => (
          <Link key={l.page} href={l.href} aria-current={l.page === current ? 'page' : undefined}>
            {l.label}
          </Link>
        ))}
        <Link className="brand-pill" href="/pair/approve" aria-current={current === 'pair' ? 'page' : undefined}>
          Pair a tablet
        </Link>
        <form action={signOutOwner}>
          <button type="submit" className="owner-signout">
            Sign out
          </button>
        </form>
      </nav>
    </header>
  )
}
