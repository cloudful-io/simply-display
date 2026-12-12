import Link from 'next/link'
import { BrandMark } from './Brand'
import DemoClip from './DemoClip'

/**
 * The full demo video's YouTube id (shown unlisted, from youtube-nocookie.com); empty hides its section.
 * The site's Content-Security-Policy (next.config.ts) allows frames from that host.
 */
const DEMO_VIDEO_ID = ''

const FEATURES = [
  {
    icon: '🖼️',
    title: 'A photo frame that stays fresh',
    text: 'Pick favorites from Google Photos and they play as a gentle slideshow, with the time and date always in view.',
  },
  {
    icon: '📅',
    title: 'Everyone’s plans in one place',
    text: 'Show up to six Google calendars, color-coded, three days at a time, up to 90 days ahead. Tag an event with @Mia and it carries that person’s badge.',
  },
  {
    icon: '✅',
    title: 'Lists the whole family can tick off',
    text: 'Show your Google Tasks lists, like groceries or chores, with what’s due first. Tap an item to tick it off, and the photos tell you what’s due today.',
  },
  {
    icon: '⛅',
    title: 'Weather before you head out',
    text: 'Today’s conditions, 15 days ahead and an hour-by-hour forecast for where you live, in °F or °C.',
  },
  {
    icon: '💡',
    title: 'Always on, never in the way',
    text: 'The screen stays awake on the counter or the wall. Tap for the calendar, lists and weather; it drifts back to photos on its own.',
  },
  {
    icon: '📱',
    title: 'Set up from your phone',
    text: 'Sign in once, then pair each tablet by scanning a code. Tablets never sign in to Google, and you can remove one anytime.',
  },
]

/** The public homepage at `/` for visitors with no household. */
export default function Homepage() {
  return (
    <div className="brand-page home">
      <header className="brand-bar">
        <span className="brand-name">
          <BrandMark /> Simply Display
        </span>
        <nav>
          <Link className="brand-pill home-bar-pair" href="/pair">
            Pair a display
          </Link>
          <Link href="/signin">Sign in</Link>
        </nav>
      </header>

      <main>
        <section className="home-hero">
          <div className="home-hero-copy">
            <p className="home-eyebrow">The family display for your kitchen counter</p>
            <h1>Your photos, plans and weather on one calm screen.</h1>
            <p className="home-lede">
              Simply Display turns a spare tablet into an always-on family hub: a slideshow of the photos you love, with
              everyone’s calendars, your shared lists and the day’s weather a tap away.
            </p>
            <div className="home-actions">
              <Link className="primary" href="/signin">
                Get started
              </Link>
              <Link href="/pair">Pair a display</Link>
            </div>
            <p className="home-note">Works in the browser on any tablet. Nothing to install.</p>
          </div>
          <DemoClip />
        </section>

        {DEMO_VIDEO_ID ? (
          <section className="home-section home-video-section">
            <h2>See it in action</h2>
            <iframe
              className="home-video"
              src={`https://www.youtube-nocookie.com/embed/${DEMO_VIDEO_ID}`}
              title="Simply Display demo"
              allow="encrypted-media; picture-in-picture; fullscreen"
              loading="lazy"
            />
          </section>
        ) : null}

        <section className="home-section">
          <h2>Everything the family needs to see, all in one location</h2>
          <div className="home-features">
            {FEATURES.map((f) => (
              <article key={f.title} className="home-feature">
                <span className="home-feature-icon" aria-hidden>
                  {f.icon}
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="home-section">
          <h2>Up and running in three steps</h2>
          <ol className="home-steps">
            <li>
              <h3>Sign in with Google</h3>
              <p>On your phone or computer. One adult owns the household, and the first sign-in creates it.</p>
            </li>
            <li>
              <h3>Choose what to show</h3>
              <p>Pick your calendars and task lists, choose photos in the Google Photos Picker, and add your family members.</p>
            </li>
            <li>
              <h3>Pair your tablets</h3>
              <p>
                On each tablet, open display.cloudful.io and tap <strong>Pair a display</strong>. Scan the code it shows
                with your phone, approve it, and the tablet comes to life. Then{' '}
                <Link href="/tablet-setup">set it up to stay on</Link>.
              </p>
            </li>
          </ol>
        </section>

        <section className="home-section home-privacy">
          <h2>Private by design</h2>
          <p className="home-section-lede">
            Simply Display only reads what it needs to show your household’s display. The one change it ever makes in
            your Google account is marking a task done when someone ticks it off.
          </p>
          <ul>
            <li>
              <strong>Sign-in:</strong> your email address and Google account ID, to sign you in and recognize your
              account.
            </li>
            <li>
              <strong>Calendar list (read-only):</strong> the list of your calendars, so you can choose which ones the
              display shows.
            </li>
            <li>
              <strong>Calendar events (read-only):</strong> events on the calendars you chose, so your paired tablets
              can show them. Simply Display never creates, changes or deletes anything in your Google Calendar.
            </li>
            <li>
              <strong>Photos you pick:</strong> only the photos you choose in the Google Photos Picker. Simply Display
              can’t see the rest of your library.
            </li>
            <li>
              <strong>Google Tasks:</strong> the names of your task lists, so you can choose which ones the display
              shows, and the open tasks on those lists. Ticking an item off on the display marks it completed in Google
              Tasks; Simply Display never creates, edits or deletes your tasks.
            </li>
          </ul>
        </section>

        <section className="home-cta">
          <h2>Bring the family’s day into view</h2>
          <div className="home-actions">
            <Link className="primary" href="/signin">
              Get started
            </Link>
            <Link href="/pair">Pair a display</Link>
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <span>Simply Display</span>
        <nav>
          <Link href="/tablet-setup">Tablet setup</Link>
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms of service</Link>
        </nav>
      </footer>
    </div>
  )
}
