# Simply Display

An always-on web page for a tablet. When idle it shows a slideshow from a Google Photos album; tap it to see the local weather and your Google Calendar. Tap outside the cards to go back to the photos; it also returns on its own after a minute without touches.

On the dashboard:

- **Weather:** current conditions and 3 days for your town. Tap the card for hour-by-hour temperature, precipitation and wind (72 hours), or search any city.
- **Calendar:** one or more calendars, with a colour legend; family-member badges from `@Name` tags in event descriptions (set `FAMILY_MEMBERS`); three days at a time; use the arrows or swipe to browse up to 90 days ahead. Tap an event for its time, location, guests and notes.

## Setup

1. **Photo album.** In Google Photos open the album → **Share** → **Create link** (link sharing on). Copy the `https://photos.app.goo.gl/…` link.
2. **Calendar.** In Google Calendar on the web: **Settings** → pick the calendar → **Integrate calendar** → copy **Secret address in iCal format**. Repeat for each calendar you want; join them with commas.
3. **Access token.** Make a long random string, e.g. `openssl rand -hex 24`. The app refuses tokens under 24 characters.
4. Copy `.env.example` to `.env.local` and fill it in (or set the same variables on your host).

```bash
npm install
```

```bash
npm run dev
```

## Deploy (Vercel)

1. Push this repository to GitHub and import it in Vercel.
2. Add the environment variables from `.env.example` (at least `ACCESS_TOKEN`, `GOOGLE_PHOTOS_ALBUM_URL`, `GOOGLE_CALENDAR_ICS_URLS`).
3. Deploy, open the site on the tablet, enter the access token once.

## On the tablet

- Allow location access when asked (or set `FALLBACK_LATITUDE`/`FALLBACK_LONGITUDE`).
- Add it to the home screen ("Add to Home Screen") for a full-screen app.
- Turn off auto-lock / screen timeout, and keep the tablet on power. The page also requests a screen wake lock where supported.
- For a dedicated kiosk: iPad **Guided Access**, or an Android kiosk browser such as Fully Kiosk.

## Limits

- Google no longer lets apps read your albums through its API, so the app reads the public share page. Google could change that page and break the slideshow; anyone with the album link can see the photos. Only about the first 300 photos of a large album are used.
- The secret calendar address gives read access to that calendar: keep it private and reset it in Google Calendar settings if it leaks.

See `docs/` for requirements and architecture.
