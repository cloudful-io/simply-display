import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Terms of service · Simply Display',
  description: 'The terms for using Simply Display.',
}

const LAST_UPDATED = 'December 7, 2026'
// TODO(#18): replace with the real address once the product domain is chosen.
const CONTACT_EMAIL = 'privacy@<domain-to-be-decided>'

export default function TermsPage() {
  return (
    <main className="legal">
      <article>
        <h1>Terms of service</h1>
        <p className="legal-meta">Simply Display · Last updated {LAST_UPDATED}</p>
        <p className="legal-draft">Draft: these terms are pending legal review.</p>

        <p>
          These terms apply when you use Simply Display, a web app that shows photos, the weather and your
          household’s calendars on a tablet. By signing in or pairing a tablet, you agree to them.
        </p>

        <h2>The service</h2>
        <p>
          Simply Display is provided “as is” and “as available”, without warranties of any kind. We try to keep it
          running and accurate, but we can’t promise it will always be available, error-free, or that calendar events
          and weather are complete or up to date. Don’t rely on it for anything where a missed event or a wrong
          forecast could cause harm. To the extent the law allows, we aren’t liable for losses arising from its use.
        </p>

        <h2>Your account and your content</h2>
        <ul>
          <li>The household owner must be an adult and is responsible for the household’s account and tablets.</li>
          <li>
            You are responsible for the content you connect: the calendars, iCal addresses, photos and shared-album
            links you add. Only connect content you have the right to show.
          </li>
          <li>You keep all rights to your content. You let us store and display it only to provide the service.</li>
          <li>Keep your Google account secure, and remove any tablet you no longer control.</li>
        </ul>

        <h2>Acceptable use</h2>
        <p>Don’t:</p>
        <ul>
          <li>use the service to break the law or to show content that is unlawful or infringes others’ rights;</li>
          <li>try to access another household’s data, or get around pairing, sign-in or rate limits;</li>
          <li>overload, probe or disrupt the service, or use automated tools to scrape it.</li>
        </ul>
        <p>We may suspend access that breaks these rules or puts the service or other households at risk.</p>

        <h2>Ending the service</h2>
        <p>
          You can stop using Simply Display at any time. We may end or change the service, or close a household’s
          access, with reasonable notice where we can.
        </p>

        <h2>Deleting your data</h2>
        <p>
          You can delete your household at any time. That removes its devices, settings, stored Google tokens, iCal
          addresses and photo copies. See the <Link href="/privacy">privacy policy</Link> for details.
        </p>

        <h2>Changes to these terms</h2>
        <p>
          We may update these terms. We’ll change the date above, and tell owners about significant changes before
          they take effect. Continuing to use the service after that means you accept the new terms.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about these terms: <span className="legal-contact">{CONTACT_EMAIL}</span>
        </p>

        <nav className="legal-nav">
          <Link href="/privacy">Privacy policy</Link>
        </nav>
      </article>
    </main>
  )
}
