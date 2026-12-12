import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Tablet setup · Simply Display',
  description: 'How to set up an iPad or Android tablet as an always-on Simply Display.',
}

/** How to keep a tablet on as a display: public, so owners and tablets can both open it. */
export default function TabletSetupPage() {
  return (
    <main className="legal">
      <article>
        <h1>Set up your tablet</h1>
        <p className="legal-meta">Keep Simply Display on, all day</p>
        <p>
          While Simply Display is open and in front, it keeps the screen awake by itself. The tablet’s own settings can
          still lock the screen, close the browser or run the battery down, so set it up once as below.
        </p>

        <h2>On any tablet</h2>
        <ol>
          <li>
            <strong>Keep it plugged in.</strong> A screen that’s always on drains the battery within hours. A stand with
            the charger attached, or a wall mount with a cable, works well.
          </li>
          <li>
            <strong>Add it to the home screen, then pair.</strong> Add display.cloudful.io to the home screen (below),
            open Simply Display from the new icon, and pair the tablet there. It then opens full screen without the
            address bar, and after a restart one tap brings the display back.
          </li>
          <li>
            <strong>Stay on Wi-Fi.</strong> The display refreshes photos, calendars, lists and the weather in the background.
            If the Wi-Fi drops, it keeps showing what it last loaded.
          </li>
        </ol>

        <h2>iPad</h2>
        <ol>
          <li>
            In Safari, open display.cloudful.io and tap <strong>Share → Add to Home Screen</strong>.
          </li>
          <li>
            Open Simply Display from the new icon, tap <strong>Pair a display</strong>, and approve the code on your
            phone. Pair from the icon, not in Safari: on an iPad, an app on the home screen keeps its own sign-ins,
            separate from Safari, so a tablet paired in Safari shows as unpaired from the icon.
          </li>
          <li>
            Go to <strong>Settings → Display &amp; Brightness → Auto-Lock</strong> and choose <strong>Never</strong>.
          </li>
          <li>
            Optional: to keep the iPad on the display, turn on <strong>Settings → Accessibility → Guided Access</strong>
            . Open the display and triple-click the top (or side) button to start it. Its <strong>Time Limits</strong>{' '}
            option can also turn the screen off overnight.
          </li>
          <li>
            Optional: turn <strong>Auto-Brightness</strong> on (in Settings → Accessibility → Display &amp; Text Size)
            to dim the screen in a dark room, or off to keep it bright.
          </li>
        </ol>

        <h2>Android tablet</h2>
        <ol>
          <li>
            In Chrome, open display.cloudful.io, tap <strong>⋮ → Add to Home screen</strong> (or{' '}
            <strong>Install app</strong>), then open Simply Display from the new icon and pair it there if it isn’t
            paired yet.
          </li>
          <li>
            Go to <strong>Settings → Display → Screen timeout</strong> and choose the longest option.
          </li>
          <li>
            To keep the screen on while charging, turn on Developer options: go to{' '}
            <strong>Settings → About tablet</strong> and tap <strong>Build number</strong> seven times. Then turn on{' '}
            <strong>Settings → System → Developer options → Stay awake</strong>. Menu names vary a little by maker.
          </li>
          <li>
            Optional: to keep the tablet on the display, turn on <strong>App pinning</strong> (in Settings → Security)
            and pin Simply Display. A kiosk browser app can also turn the screen off and on at set times and reopen the
            display after a restart.
          </li>
        </ol>

        <h2>Tips</h2>
        <ul>
          <li>
            <strong>Overnight:</strong> Simply Display doesn’t turn the screen off on a schedule. Use Guided Access time
            limits on an iPad, or a kiosk app’s schedule on Android.
          </li>
          <li>
            <strong>Screen burn-in:</strong> ordinary LCD tablets aren’t affected. On OLED screens the changing photos
            help; lower brightness helps more.
          </li>
          <li>
            <strong>Paired twice?</strong> If you paired in the browser first and again from the icon, the tablet is
            listed twice on your Devices page. Remove the one that’s no longer seen.
          </li>
          <li>
            <strong>After an update:</strong> system updates sometimes restart the tablet. Tap the Simply Display icon on
            the home screen to bring the display back; it stays paired.
          </li>
          <li>
            <strong>Showing the calendar:</strong> tap the screen for the calendar and weather, or switch to{' '}
            <strong>Lists</strong> to tick items off. It goes back to photos on its own after a short while.
          </li>
        </ul>

        <nav className="legal-nav">
          <Link href="/">Simply Display home</Link>
        </nav>
      </article>
    </main>
  )
}
