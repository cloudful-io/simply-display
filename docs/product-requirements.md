# Product Requirements

## Product summary

Simply Display is an always-on web page for a wall or counter tablet. While nobody is using it, it shows a slideshow of photos from one Google Photos album. When someone touches it, it shows the local weather and the calendar for today, tomorrow and the day after.

## Goals

- A photo frame that runs unattended for weeks.
- Glanceable weather and upcoming appointments with one tap.
- Personal data (photos, calendar) visible only on the owner's devices.

## Non-goals

- Editing calendar events or managing photos from the display.
- Multiple users or accounts.

## Functional requirements

### PR-1: Photo slideshow
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Shows photos from one Google Photos album shared by link (`GOOGLE_PHOTOS_ALBUM_URL`), shuffled, with a cross-fade every `SLIDE_SECONDS` (default 15).
  - [x] Shows the time and date over the photos.
  - [x] Re-reads the album hourly, so newly added photos appear without a reload.

### PR-2: Dashboard on interaction
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Any touch, key or scroll opens the dashboard.
  - [x] The dashboard returns to the slideshow after `IDLE_SECONDS` (default 60) without interaction, or on "Show photos".

### PR-3: Weather for the current location
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Uses the tablet's location; falls back to the last known location, then to `FALLBACK_LATITUDE`/`FALLBACK_LONGITUDE`.
  - [x] Shows the town name (e.g. "Great Falls, VA"), or `FALLBACK_LOCATION_NAME` when set.
  - [x] Shows current conditions and a 3-day forecast (high/low, chance of rain), refreshed every 15 minutes, in `TEMPERATURE_UNIT`.
  - [x] A search button on the weather card finds any city by name; picking one shows that city's weather until "My location" is tapped or the display returns to the slideshow.
  - [x] Tapping the weather card opens hourly charts of temperature, chance of precipitation and wind speed/gusts for the next 72 hours, shown 24 hours at a time with previous/next arrows, each with a tap-to-read crosshair and a table view.

### PR-4: Three-day agenda
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Lists events from one or more Google Calendars (`GOOGLE_CALENDAR_ICS_URLS`) for today, tomorrow and the day after, in the tablet's time zone.
  - [x] Includes recurring events (with exclusions and moved occurrences), all-day and multi-day events; colours events by calendar.
  - [x] Arrows (or a left/right swipe) step through later days three at a time, up to 90 days ahead; a Today button jumps back, and the calendar returns to today when the display goes back to photos.
  - [x] Refreshes every 5 minutes.
  - [x] Tapping an event shows its details: calendar, full date and time, whether it repeats, location, video-call link, organizer, guests with their replies, and notes (Google's formatting flattened to plain text).

### PR-5: Access control
- **Priority:** Must
- **Acceptance criteria:**
  - [x] In production every page and API requires a cookie set by entering `ACCESS_TOKEN` once on `/login`.
  - [x] Production without `ACCESS_TOKEN` refuses all requests.

## Quality requirements

- Keeps the screen awake where the Screen Wake Lock API is available.
- Keeps showing the last good data when a refresh fails, with a "may be out of date" note.

## Constraints and assumptions

- Google no longer lets third-party apps read arbitrary Google Photos albums through the Library API (since March 2025). The app reads the album's public share page instead. This format is unofficial and may change; only the photos in the page's initial load (about the first 300) are used.
- The calendar is read from each calendar's "Secret address in iCal format", so no Google OAuth is needed.

## Open questions

- [ ] Hosting provider (Vercel is assumed by the docs; any Node host works).
