# Simply Display

An always-on web page for a tablet. When idle it shows a slideshow of photos picked from your Google Photos, with the time, the date, the current temperature and how many list items are due today; tap it to see the local weather and your Google Calendars. Tap outside the cards to go back to the photos; it also returns on its own after a minute without touches.

On the dashboard:

- **Weather:** current conditions and 15 days for your town, three at a time: use the arrows or swipe to look ahead (days beyond the first week are marked as less certain). Tap the card, or a day, for hour-by-hour temperature, precipitation and wind (7 days), or search any city.
- **Lists:** with Google Tasks connected, a Calendar | Lists switch shows the task lists you choose, such as a shopping list or chores, with items due soonest first. Tap an item to tick it off in Google Tasks (with Undo for a few seconds). Add and edit items in Google Tasks on your phone.
- **Calendar:** the Google calendars you choose, with a color legend; family-member badges from `@Name` tags in event descriptions; three days at a time; use the arrows or swipe to browse up to 90 days ahead. Tap an event for its time, location, guests, reminders and notes.

## Using it

1. Open [display.cloudful.io](https://display.cloudful.io) on your phone or computer and tap **Sign in with Google**. The first sign-in creates your household.
2. In **Settings**, connect Google Calendar and choose up to 6 calendars, add family members, connect Google Tasks and choose up to 6 lists, connect Google Photos and pick photos, and set your weather units and a fallback location.
3. On the tablet, open `display.cloudful.io`, add it to the home screen, open it from the new icon and tap **Pair a display** (or go straight to `display.cloudful.io/pair`). It shows a pairing code and a QR code: scan it with your phone (or open **Pair a tablet** from your account page), approve the code and name the tablet. Pair from the home-screen icon: on an iPad, a home-screen app keeps its own sign-ins, separate from Safari.

Manage tablets on the **Devices** page. Deleting the household (Settings → Household) removes its data and asks Google to revoke the app's access.

## Running it yourself

The app needs Postgres, a Google OAuth client with the Google Calendar, Google Tasks and Google Photos Picker APIs enabled, and a private Vercel Blob store for photo copies. Copy `.env.example` to `.env.local` and fill it in, then:

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run dev
```

See [`docs/development.md`](docs/development.md) for local setup and [`docs/system-architecture.md`](docs/system-architecture.md) for configuration and deployment on Vercel.

## On the tablet

- Allow location access when asked (or set a fallback location in Settings → Weather).
- Add it to the home screen ("Add to Home Screen") before pairing, for a full-screen app with the Simply Display icon.
- Turn off auto-lock / screen timeout, and keep the tablet on power. The page also requests a screen wake lock where supported.
- For a dedicated kiosk: iPad **Guided Access**, or an Android kiosk browser such as Fully Kiosk.
- Step-by-step instructions for iPad and Android are on [display.cloudful.io/tablet-setup](https://display.cloudful.io/tablet-setup).

## Limits

- Photos are the ones you pick in Google's Photos Picker. Changes made later in Google Photos don't reach the display; pick again to update it.
- Only Google calendars are shown. A calendar from elsewhere (Apple iCloud, Outlook) can be subscribed to in Google Calendar and then chosen.
- Until Google approves the app, only accounts on its test-user list can sign in, and Google access has to be reconnected every 7 days.

See `docs/` for requirements and architecture.
