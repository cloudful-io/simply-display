import Link from 'next/link'

/**
 * The demo video's YouTube id (shown unlisted, from youtube-nocookie.com); empty hides the video.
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
    text: 'Show up to six Google calendars side by side, color-coded, three days at a time. Swipe to look up to 90 days ahead.',
  },
  {
    icon: '👨‍👩‍👧',
    title: 'Who it’s for, at a glance',
    text: 'Tag an event with @Mia or @Dad and it carries that person’s badge, so everyone can spot their own day.',
  },
  {
    icon: '⛅',
    title: 'Weather before you head out',
    text: 'Today’s conditions and an hour-by-hour forecast for where you live, in °F or °C.',
  },
  {
    icon: '💡',
    title: 'Always on, never in the way',
    text: 'The screen stays awake on the counter or the wall. Tap for the calendar and weather; it drifts back to photos on its own.',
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
    <div className="home">
      <header className="home-bar">
        <span className="home-brand">
          <BrandMark /> Simply Display
        </span>
        <nav>
          <Link className="home-bar-pair" href="/pair">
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
              everyone’s calendars and the day’s weather a tap away.
            </p>
            <div className="home-actions">
              <Link className="primary" href="/signin">
                Get started
              </Link>
              <Link href="/pair">Pair a display</Link>
            </div>
            <p className="home-note">Works in the browser on any tablet. Nothing to install.</p>
          </div>
          <DisplayPreview />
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
              <p>Pick your calendars, choose photos in the Google Photos Picker, and add your family members.</p>
            </li>
            <li>
              <h3>Pair your tablets</h3>
              <p>
                On each tablet, open display.cloudful.io and tap <strong>Pair a display</strong>. Scan the code it shows
                with your phone, approve it, and the tablet comes to life.
              </p>
            </li>
          </ol>
        </section>

        <section className="home-section home-privacy">
          <h2>Private by design</h2>
          <p className="home-section-lede">
            Simply Display only reads what it needs to show your household’s display, and never changes anything in
            your Google account.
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
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms of service</Link>
        </nav>
      </footer>
    </div>
  )
}

/** The app icon, drawn inline. */
function BrandMark() {
  return (
    <svg className="home-mark" viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="12" fill="#111" />
      <rect x="10" y="14" width="44" height="32" rx="4" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="24" cy="26" r="4" fill="#fbbf24" />
      <path d="M14 42l12-10 8 7 6-5 10 8z" fill="#60a5fa" />
      <rect x="26" y="50" width="12" height="4" rx="2" fill="#fff" />
    </svg>
  )
}

/** An illustration of a tablet showing the display: a scenic "photo", the clock, the weather and today's events. */
function DisplayPreview() {
  return (
    <div className="home-preview" role="img" aria-label="A tablet showing a photo with the time, the weather and today’s family events">
      <div className="home-tablet">
        <div className="home-screen">
          <svg className="home-scene" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden>
            <defs>
              <linearGradient id="home-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1e3a8a" />
                <stop offset="0.55" stopColor="#c2410c" />
                <stop offset="1" stopColor="#fbbf24" />
              </linearGradient>
            </defs>
            <rect width="400" height="260" fill="url(#home-sky)" />
            <circle cx="290" cy="150" r="34" fill="#fde68a" opacity="0.9" />
            <path d="M0 190 L70 130 L130 175 L200 110 L280 180 L340 140 L400 170 L400 260 L0 260Z" fill="#3b1f4a" />
            <path d="M0 220 L90 180 L170 215 L260 175 L340 210 L400 195 L400 260 L0 260Z" fill="#1c1030" />
          </svg>
          <div className="home-weather">☀ 48°</div>
          <div className="home-clock">
            <span className="home-time">7:42</span>
            <span className="home-date">Friday, December 11</span>
          </div>
        </div>
      </div>
      <div className="home-agenda">
        <p className="home-agenda-title">Today</p>
        <AgendaItem time="8:00" title="Soccer practice" who="Mia" color="#60a5fa" />
        <AgendaItem time="12:30" title="Lunch with Grandma" who="All" color="#a78bfa" />
        <AgendaItem time="5:15" title="Piano lesson" who="Leo" color="#34d399" />
      </div>
    </div>
  )
}

function AgendaItem({ time, title, who, color }: { time: string; title: string; who: string; color: string }) {
  return (
    <div className="home-agenda-item">
      <span className="home-agenda-bar" style={{ background: color }} />
      <span className="home-agenda-time">{time}</span>
      <span className="home-agenda-name">{title}</span>
      <span className="home-agenda-who">{who}</span>
    </div>
  )
}
