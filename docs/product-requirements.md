# Product Requirements

## Product summary

Simply Display is an always-on web page for a wall or counter tablet. While nobody is using it, it shows a slideshow of photos from one Google Photos album. A touch brings up a dashboard with the local weather and the household's Google Calendars, with each event marked by the family members it involves. From there you can look at the weather hour by hour, check another city's weather, open any event for its details and reminders, and browse the calendar weeks ahead. A tap outside the cards, or a minute without touches, goes back to the photos.

## Goals

- A photo frame that runs unattended for weeks.
- Glanceable weather and upcoming appointments with one tap, and more detail one tap further.
- Personal data (photos, calendar) visible only on the owner's devices.

## Non-goals

- Editing calendar events or managing photos from the display.
- Multiple users or accounts (a design for offering the app to other households is proposed, not built; see Open questions).
- Opening links or other apps from the display (it must stay on the display).

## Users and use cases

| User | Need | Desired outcome |
| --- | --- | --- |
| Household member passing by | See family photos | Photos rotate without anyone touching the tablet |
| Household member planning the day | Weather and today's appointments | One tap shows both; it returns to photos by itself |
| Household member planning ahead | Rain timing, later appointments, who is coming | Hourly charts, browsing days ahead, event details |
| Household member checking their own schedule | Which events involve them | Their initial on each of their events, and a member legend |
| Owner | Keep the display private and running | One-time token per device; nothing to maintain day to day |

## Functional requirements

### PR-1: Photo slideshow
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Shows photos from one Google Photos album shared by link (`GOOGLE_PHOTOS_ALBUM_URL`), shuffled, with a cross-fade every `SLIDE_SECONDS` (default 15).
  - [x] Shows the time and date over the photos.
  - [x] Re-reads the album hourly, so newly added photos appear without a reload.
  - [x] Household mode: the owner connects Google Photos on the settings page and picks photos in Google's Picker (**Add photos** or **Replace photos**, up to 300). The display keeps its own copies, encrypted in private storage, so they still load after the Picker's links expire; later changes in Google Photos need another pick. With no photos picked, the slideshow shows the clock on a plain background.

### PR-2: Dashboard on interaction
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Any touch, key or scroll opens the dashboard.
  - [x] The tap that wakes the dashboard doesn't also press anything on it.
  - [x] The dashboard returns to the slideshow after `IDLE_SECONDS` (default 60) without interaction, or when you tap the background (anywhere outside the cards, the calendar column and pop-ups). A small photos icon in the bottom corner hints at this.
  - [x] Returning to the slideshow resets the dashboard: pop-ups close, a searched city goes back to the tablet's location, and the calendar goes back to today.
  - [x] Each card has a header icon: weather (or a pin for a searched city) and a calendar page showing the day's date.

### PR-3: Weather
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Uses the tablet's location; falls back to the last known location, then to `FALLBACK_LATITUDE`/`FALLBACK_LONGITUDE`.
  - [x] Shows the town name (e.g. "Evanston, IL", not the metro area "Chicago"), or `FALLBACK_LOCATION_NAME` when set.
  - [x] Shows current conditions (temperature, feels-like, humidity, wind) and a 3-day forecast (high/low, chance of rain), refreshed every 15 minutes, in `TEMPERATURE_UNIT`.
  - [x] A search button finds any city by name (results distinguish same-named places, e.g. "Paris, France" and "Paris, TX"). Picking one shows that city's weather until "My location" is tapped or the display returns to the slideshow.
  - [x] Tapping anywhere on the weather card (other than its buttons) opens an hourly view for the next 72 hours, 24 hours at a time with previous/next arrows.
  - [x] The hourly view switches between temperature (line, weather icons), chance of precipitation (bars, amount in the readout) and wind speed with gusts (two lines). Tapping or dragging across a chart, or the arrow keys, reads out each hour. A table view lists every hour, including wind direction.
  - [x] Hourly pages share one scale so they compare fairly; times are the location's local time.

### PR-4: Calendar
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Lists events from one or more Google Calendars (`GOOGLE_CALENDAR_ICS_URLS`, comma-separated), three days at a time starting today, in the tablet's time zone. Refreshes every 5 minutes.
  - [x] Includes recurring events (with exclusions and moved occurrences), all-day and multi-day events; colours events by calendar.
  - [x] With more than one calendar, a legend under the day arrows names each calendar (as Google names it, or "Calendar 2" etc.) next to its colour. With one calendar there's no legend.
  - [x] Family members listed in `FAMILY_MEMBERS` (with optional nicknames) are tagged on an event by writing `@Name` in its description. Tagged events show each member's initial as a coloured badge before the title, a member legend names them, and the event details say who the event is for. Tags are matched case-insensitively, possessives count, email addresses and unknown tags are ignored, and tag-only lines are hidden from the notes.
  - [x] If one calendar can't be loaded, the others still show and the legend marks it "didn't load". Only when every calendar fails does the card show an error.
  - [x] Arrows (or a left/right swipe) step through later days three at a time, up to 90 days ahead; a Today button jumps back. "Today" and "Tomorrow" labels follow the real dates.
  - [x] Tapping an event shows its details: calendar, full date and time, whether it repeats, location, video-call link (as text), organizer, guests with their replies, reminders carried in the feed (e.g. "15 minutes before", "9:00 AM the day before"), and notes (Google's formatting flattened to plain text).
  - [x] Household mode: the owner connects Google Calendar on the settings page (read-only access, asked for then and not at sign-in), ticks up to 6 calendars and puts them in order. The legend shows them in that order. Events come from the Google Calendar API, with the same badges, reminders, paging and "didn't load" handling, and notifications set in Google itself show as reminders. With none chosen, the card says "No calendars selected".
  - [x] Household mode: if Google access is revoked or expires, tablets keep their last good calendar with "Calendar may be out of date"; the owner sees **Reconnect Google** on the display and on the settings page.

### PR-5: Access control
- **Priority:** Must
- **Acceptance criteria:**
  - [x] In production every page and API requires a cookie set by entering `ACCESS_TOKEN` once on `/login`; the cookie lasts 400 days.
  - [x] Production without `ACCESS_TOKEN` refuses all requests. In development, an unset token leaves the app open.
  - [x] A token under 24 characters, or the old example placeholder, is refused in every environment.
  - [x] Household mode (`DATABASE_URL` set): owners sign in with Google on `/signin`, asking only for `openid` and `email`; the first sign-in creates their household. Pages and APIs need an owner session (pages go to `/signin`, APIs answer 401); the shared-token login is retired there. Sessions last 30 days.
  - [x] Single-household mode: `/signin`, `/account` and the Auth.js routes answer 404, and the token login is unchanged.
  - [x] Household mode: an unpaired tablet opening the display shows a pairing code and QR code on `/pair`. The code lasts 10 minutes, is replaced automatically, and works once.
  - [x] Household mode: the owner approves a tablet at `/pair/approve` (typing the code, or scanning the QR code, signing in first if needed) and names it. A wrong, expired or used code shows "That code didn't match". The waiting tablet learns it was approved within a few seconds.
  - [x] Household mode: the owner's **Devices** page lists each tablet's name, when it was paired and when it was last seen, with **Rename** and **Remove**. A removed tablet's device is revoked, so it's refused from its next request.
  - [x] Household mode: a paired tablet gets in with its own device token, with no `ACCESS_TOKEN`. The token opens the display and its APIs for that tablet's household only, never the owner's pages. It's replaced after 30 days (the old one works for 24 more hours), and a removed tablet returns to the pairing screen.
  - [x] Household mode: pairing (new codes, status checks, approval) is rate-limited per IP address and per code, and sign-in per IP address. Over a limit the server answers 429 with a retry time; the tablet waits it out, and the approval and sign-in pages say how long to wait. Normal use stays well under the limits.

### PR-6: Hosting and deployment
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Runs on Vercel. Every merge to `main` on GitHub deploys to production automatically.
  - [x] Each pull request gets a preview build, which only signed-in Vercel team members can open. Secrets are set for Production only.
  - [x] Settings are environment variables (see the configuration table in `docs/system-architecture.md`). Changing one takes effect on the next deploy.
  - [x] Server errors are logged as structured lines in Vercel's logs, and page views are counted by Vercel Web Analytics without cookies, never with query strings (#30).
  - [ ] Google approves the app's OAuth permissions, and a beta of about 5 households runs for 2 weeks with no open blocking bugs (#30).

## Quality requirements

- **Always on:** keeps the screen awake where the Screen Wake Lock API is available.
- **Resilience:** keeps showing the last good data when a refresh fails, with a "may be out of date" note; while the calendar loads another range, the previous one stays visible, dimmed.
- **Accessibility:** icon-only buttons have names for screen readers and hover tooltips; every chart has a keyboard readout and a table view; colour is never the only way to tell things apart (chart legends and labels, calendar names in the legend, initials in member badges); chart and badge colours pass colour-blind separation checks against the panel background, and badge letters have at least 5.3:1 contrast.
- **Touch:** icon buttons are 40–44 px; text buttons ("Today", "My location") are about 35 px; swipes don't also open the event they start on.
- **Privacy:** location sent to third-party services is rounded to about 1 km; event notes are shown as plain text only; member tags are read on the server and tag-only lines are not sent to the tablet.
- **Security:** strict browser security headers (content policy limited to the services the app uses, no framing), a login gate that is private by default, and a development server reachable only from the developer's computer. In household mode, owner sessions are encrypted cookies, only Google accounts with a verified email can sign in, and the household a request belongs to is set by the server, never by the browser.

## Constraints and assumptions

### Constraints

- Google no longer lets third-party apps read arbitrary Google Photos albums through the Library API (since March 2025). The app reads the album's public share page instead. This format is unofficial and may change; only the photos in the page's initial load (about the first 300) are used. Anyone with the album link can see the photos.
- The calendar is read from each calendar's "Secret address in iCal format", so no Google OAuth is needed. Anyone with that address can read the calendar.
- Location and the screen wake lock only work over HTTPS (or on `localhost`).
- Vercel's Hobby plan connects only to personal or public GitHub repositories (the repository is public for this reason) and doesn't allow commercial use.

### Assumptions to validate

- The slideshow works with the owner's real shared album (only tested against sample page text so far).
- The layout and touch targets work on the owner's tablet.

## Known limitations

- Single-household mode: Google's secret iCal feed leaves out the notifications set in Google Calendar itself. Only reminders stored with the event (typically ones added in another app, such as Apple Calendar) can be shown. Household mode reads the Google Calendar API and shows them, except the default notifications of all-day events, which the API doesn't provide.
- Google can take several hours to reflect calendar edits in the secret iCal feed.
- Redeploying an older deployment in Vercel rebuilds that deployment's code, not the latest `main`.
- A cancelled occurrence of a repeating event still appears in the calendar if Google's feed lists it.

## Open questions

- [ ] Offering Simply Display as a product to other households: Google sign-in, tablet pairing and per-household data in place of the shared token. Proposed design: [`docs/features/household-accounts.md`](features/household-accounts.md).
- [ ] Which additional cards to add. Candidates discussed, none approved: weather alerts, trash and recycling day, countdowns, sun and moon, air quality, headlines.

## Out of scope

- Writing to Google Photos or Google Calendar.
- Push notifications or sound.
