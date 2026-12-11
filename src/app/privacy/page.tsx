import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Privacy policy · Simply Display',
  description: 'How Simply Display handles household data and Google user data.',
}

const LAST_UPDATED = 'December 9, 2026'
const CONTACT_EMAIL = 'support@cloudful.io'

export default function PrivacyPage() {
  return (
    <main className="legal">
      <article>
        <h1>Privacy policy</h1>
        <p className="legal-meta">Simply Display · Last updated {LAST_UPDATED}</p>
        <p className="legal-draft">
          Draft: this policy is pending legal review. It describes Simply Display with household accounts, which is
          still being built; it will be finalised before Google sign-in is offered to the public.
        </p>

        <p>
          Simply Display turns a tablet into an always-on photo frame with the time, the weather and your household’s
          calendars. This policy explains what data it uses, why, where it is kept and how to delete it.
        </p>

        <h2>Who signs in</h2>
        <p>
          Each household has one owner: an adult who signs in with their Google account. Tablets don’t sign in;
          the owner pairs each one by approving a short code. Nobody creates a password with us.
        </p>

        <h2>Data we read from Google, and why</h2>
        <ul>
          <li>
            <strong>Your email address and Google account ID</strong>, to sign you in and to recognise your account
            next time.
          </li>
          <li>
            <strong>Your calendars (read-only):</strong> the list of your calendars, so you can choose which to show,
            and the events and reminders on the calendars you choose, so the tablet can show them. We never create,
            change or delete anything in your Google Calendar.
          </li>
          <li>
            <strong>Photos you pick</strong> in the Google Photos Picker, to show in the slideshow. We only see the
            photos you choose there, not the rest of your library or albums.
          </li>
        </ul>

        <h2>Other data we keep</h2>
        <ul>
          <li>
            <strong>Secret iCal addresses</strong> (optional), if you add calendars from outside Google such as Apple
            iCloud or Outlook.
          </li>
          <li>
            <strong>A public shared-album link</strong> (optional), if you choose to show a Google Photos shared
            album.
          </li>
          <li>
            <strong>Household settings:</strong> family member names and nicknames (used as tags on calendar events),
            temperature unit, fallback location, and idle and slide timing.
          </li>
          <li>
            <strong>Devices:</strong> each tablet’s name, when it was paired and when it was last seen.
          </li>
        </ul>

        <h2>Where it is stored and how it is protected</h2>
        <ul>
          <li>The service is hosted on Vercel. Household data is kept in a Postgres database.</li>
          <li>
            Screen-sized copies of the photos you pick are kept in private Vercel Blob storage, in a folder for your
            household. Only your household’s paired tablets and your signed-in account can load them.
          </li>
          <li>
            Google access tokens (refresh tokens) and secret iCal addresses are encrypted at rest, with a key kept
            outside the database.
          </li>
          <li>Device tokens and pairing codes are stored only as one-way hashes.</li>
          <li>All traffic uses HTTPS. Every request is limited to the data of one household.</li>
        </ul>

        <h2>How long we keep it, and how to delete it</h2>
        <ul>
          <li>We keep your data for as long as your household exists.</li>
          <li>
            You can delete your household at any time on the Settings page (Household tab). That deletes its devices,
            settings, calendars, stored Google tokens, iCal addresses and photo copies, and asks Google to revoke the
            access you gave Simply Display. Its tablets go back to the pairing screen.
          </li>
          <li>
            Removing a tablet from your Devices list stops it working on its next request. Picking photos again
            replaces or adds copies.
          </li>
          <li>
            You can also revoke Simply Display’s access to your Google account at any time on your{' '}
            <a href="https://myaccount.google.com/permissions">Google Account permissions page</a>. The tablet then
            keeps showing its last data until you reconnect.
          </li>
        </ul>

        <h2>Who we share it with</h2>
        <ul>
          <li>We don’t sell your data, and we don’t use it for advertising.</li>
          <li>
            We share it only with the service providers that run Simply Display for us: Vercel (hosting, photo
            storage, error logs and page-view counts) and the database host. They process it on our behalf and for no
            other purpose.
          </li>
          <li>
            Page views are counted with Vercel Web Analytics, which uses no cookies and doesn’t identify you. It records
            the page’s address (without anything after a “?”), and the browser and country of the visit.
          </li>
          <li>
            Weather and place names come from Open-Meteo and BigDataCloud. The tablet asks them directly using its
            approximate location (or your fallback location). No account data, calendar data or photos are sent to
            them.
          </li>
          <li>We may disclose data if the law requires it.</li>
        </ul>

        <h2>Google API Services User Data Policy</h2>
        <p>
          Simply Display’s use and transfer of information received from Google APIs complies with the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. In particular:
        </p>
        <ul>
          <li>
            We use Google user data only to provide the display features you see: signing you in and
            showing your calendars and picked photos.
          </li>
          <li>
            We don’t transfer it to anyone except as needed to provide those features, to keep the service secure, or
            to comply with the law.
          </li>
          <li>
            We don’t use it, or transfer it, for advertising, including personalised or retargeted ads, and we don’t
            use it to determine credit-worthiness or for lending.
          </li>
          <li>
            No person reads it unless you give us permission (for example, to help with a support request), it is
            needed for security purposes such as investigating abuse, or the law requires it.
          </li>
          <li>We don’t use Google user data to train AI or machine-learning models.</li>
        </ul>

        <h2>Children</h2>
        <p>
          Simply Display is not directed at children, and only an adult owner signs in. The owner may add children’s
          names or nicknames as family members, which appear as tags on calendar events on the household’s own
          tablets.
        </p>

        <h2>Changes to this policy</h2>
        <p>
          If we change this policy, we’ll update the date above. For significant changes, we’ll tell owners before
          they take effect.
        </p>

        <h2>Contact</h2>
        <p>
          Questions or requests about your data: <span className="legal-contact">{CONTACT_EMAIL}</span>
        </p>

        <nav className="legal-nav">
          <Link href="/terms">Terms of service</Link>
        </nav>
      </article>
    </main>
  )
}
