# System Architecture

## Purpose and scope

A single Next.js application, hosted on Vercel and deployed from GitHub. It has a client-side display (slideshow and dashboard) and a few server routes that read each household's data from Postgres, Vercel Blob and Google, so Google tokens and photo copies never reach the browser except as the household's own images and events. Owners sign in with Google; tablets are paired to a household. Public, keyless services (weather, place names) are called straight from the browser.

## Context

### Users and external systems

| Actor or system | Relationship to this system |
| --- | --- |
| Tablet browser | Shows the display; holds its device token cookie; provides location and time zone |
| Owner's browser | Signs in with Google; settings, devices and pairing approval |
| Google Photos Picker API (`photospicker.googleapis.com`) | The owner picks photos in Google's Picker; the server reads the picked items and downloads each once, sized by Google |
| Vercel Blob (private store) | The screen-sized copies of picked photos, encrypted, one folder per household; read only by the server |
| Google Calendar API (`www.googleapis.com/calendar/v3`) | Server lists the owner's calendars and fetches events with their read-only grant, cached a minute per household |
| Google Tasks API (`tasks.googleapis.com/tasks/v1`) | Server lists the owner's task lists and reads open tasks on the chosen ones, cached a minute per household (#77). The scope could also write; the app only ever marks a task done or not done (#78) |
| Google OAuth (`accounts.google.com`, `oauth2.googleapis.com`) | Owner sign-in, the calendar, photos and tasks grant, and refreshing access tokens |
| Open-Meteo forecast (`api.open-meteo.com`) | Browser fetches current, daily (15 days) and hourly (7 days) weather in one request (no key) |
| Open-Meteo geocoding (`geocoding-api.open-meteo.com`) | Browser searches city names for the ad hoc city search (no key) |
| BigDataCloud reverse geocoding | Browser looks up the town name for the tablet's location, rounded to ~1 km (no key) |

### Context diagram

```mermaid
flowchart LR
  T[Tablet browser] -->|/api/photos, /api/calendar, /api/lists, /api/pair| S[Next.js server]
  O[Owner's browser] -->|/signin, /settings, /devices, /pair/approve| S
  S --> PG[Postgres]
  S --> PP[Google Photos Picker API]
  S --> VB[Vercel Blob, encrypted photo copies]
  S --> GCA[Google Calendar API]
  S --> GTA[Google Tasks API]
  S --> GO[Google OAuth]
  T --> OM[Open-Meteo forecast + geocoding]
  T --> BDC[BigDataCloud reverse geocoding]
```

## Components

### Server

| Component | Responsibility | Interfaces |
| --- | --- | --- |
| `src/proxy.ts` | Gate for every route except Next.js build assets and Vercel's own `/_vercel/` paths (Web Analytics). An owner session or a paired tablet's device token (cookie `sd_device`, looked up, rotated and touched by `authenticateDevice`), with `/signin`, `/api/auth/*`, `/pair`, `/api/pair/start`, `/api/pair/status`, `/privacy`, `/terms`, `/tablet-setup`, the manifest and icons (`/icon.svg`, `/apple-icon.png`, `/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-maskable-512.png`) and the homepage's demo files (`/demo/simply-display.webm`, `/demo/simply-display-poster.jpg`) public, each matched exactly; `/` is the display with a household and the public homepage without one (a tablet whose token stopped working goes to `/pair` instead), and other pages go to `/signin` (`/pair/approve` adds `?next=` so sign-in comes back to it with the code), and the household id (from the session, or else the device) is passed on in the `x-simply-household` request header. A device token opens the display and its APIs but never the owner's pages (`/account`, `/settings`, `/devices`, `/pair/approve`); a paired tablet on `/pair` goes back to `/`; a token that no longer works is cleared; the retired `/login` goes to `/`. APIs answer 401. Without `DATABASE_URL`, `AUTH_SECRET` or the Google client settings, everything but the homepage and legal pages answers 503 naming what's missing. Decisions are in `src/lib/gate.ts` | The Auth.js session cookie, or `sd_device` |
| `src/auth.ts` | Auth.js v5 configuration: Google provider (`openid email`), encrypted JWT sessions (30 days) holding the household id, which the first sign-in creates | Auth.js |
| `src/app/api/auth/[...nextauth]` | Auth.js routes (sign-in, Google callback, sign-out, session), rate-limited per IP address | Auth.js |
| `src/app/signin/page.tsx`, `src/app/account/page.tsx` | "Sign in with Google" (afterwards it returns to `?next=` only if that's the approval page, otherwise `/account`); the owner's household (name, signed-in email) with cards for the display, Settings (calendar and photo counts), Devices (paired tablet count) and pairing. After a household is deleted, the sign-in page says so (`?deleted=`), and links to Google's permissions page if revoking failed. | Server actions |
| `src/components/OwnerHeader.tsx`, `src/components/Brand.tsx` | The header on the owner's pages (`/account`, `/settings`, `/devices`, `/pair/approve`): the app icon linking to `/account`, Household · Settings · Devices (the current page marked), **Pair a tablet** and **Sign out** (a server action). These pages and the homepage share the brand mark and the `brand-page` / `brand-bar` styles | Server action (sign-out) |
| `src/app/settings/` | The household's settings, in five tabs (the hash names the tab: `#calendars`, `#lists`, `#photos`, `#weather`, `#household`). **Calendars**: connect Google Calendar, or reconnect it; tick up to 6 of the owner's calendars and put them in order (with a filter when there are many); family members and nicknames. **Lists**: connect Google Tasks, or reconnect it; tick up to 6 of the owner's task lists and put them in order (the same picker as calendars, `OrderedPicker`). **Photos**: connect Google Photos, pick or replace photos, thumbnails of the copies; slideshow timing. **Weather**: units and fallback location. **Household**: delete the household, confirmed by typing its name. Members, weather and timing each save on their own, keeping the other parts as saved. Settings are validated with a message per field; other stored settings are kept. | Server actions `connectCalendars`, `saveCalendars`, `connectTasks`, `saveTaskLists`, `connectPhotos`, `startPicking`, `importPicked`, `saveSettings`, `deleteHouseholdAction` |
| `src/app/pair/` | The unpaired tablet's screen: a pairing code, a QR code for the approval page, and a fresh code when it expires. Checks every 3 seconds whether the code was approved, then opens the display. A note says to add the site to the home screen first and pair from its icon, linking `/tablet-setup`. | `/api/pair/start`, `/api/pair/status` |
| `src/app/pair/approve/` | The owner approves a tablet's code (typed, or filled in from the QR code's `?code=`) and names it. A wrong, expired or used code says "That code didn't match". Signed-out owners sign in first and come back with the code. The "Tablet paired" message links `/tablet-setup` and says to pair again from the icon if the tablet is then added to an iPad's home screen. | Server action `approveTablet` |
| `src/app/devices/` | The household's tablets that haven't been removed: name, paired date and last seen (in the owner's time zone), with **Rename** and **Remove** (which revokes the device). Links `/tablet-setup`. | Server actions `renameTablet`, `removeTablet` |
| `src/app/api/pair/start` | A new 10-minute code for this tablet, replacing any unapproved one it had. Sets the tablet's nonce cookie `sd_pair` (random, `HttpOnly`, `SameSite=Strict`, path `/api/pair`), keeping an existing one | `POST` → `{ code: "K7P-4QD", expiresAt }` |
| `src/app/api/pair/status` | Whether the tablet's code was approved. Only the tablet holding the code's nonce gets a real answer | `POST { code }` → `{ status: "waiting" \| "approved" \| "expired" }` |
| `src/app/page.tsx`, `src/components/Homepage.tsx` | `/`: the household's display for its owner or a paired tablet; for anyone else the public homepage (what the app does, with a demo clip in the hero; how it uses Google data; links to sign in, pairing and `/tablet-setup`; and the full demo video once `DEMO_VIDEO_ID` is set). The homepage URL for Google's OAuth verification, open even when the app is misconfigured, and the only indexable page | None |
| `src/app/privacy/page.tsx`, `src/app/terms/page.tsx` | Static privacy policy and terms, public even when the app is misconfigured | None |
| `src/app/tablet-setup/page.tsx` | Static guide to keeping a tablet on as a display (iPad and Android settings, adding to the home screen before pairing, tips), public even when the app is misconfigured | None |
| `src/components/DemoClip.tsx`, `public/demo/` | The homepage hero's 27-second demo clip (VP9 WebM, rendered outside the repo from the app's own screens) and its poster, a frame from 4.2 seconds in. Click to play: `preload="none"`, so nothing downloads until the visitor presses play; it plays once. Browsers without WebM show the poster | Static files |
| `src/app/manifest.ts`, `src/app/icon.svg`, `src/app/apple-icon.png`, `public/icons/` | The web app manifest (`start_url: /pair`, full screen) and icons, all drawn from `icon.svg`: the SVG favicon, a 180 px apple-touch-icon with a full-bleed tile (iOS rounds it), and 192 and 512 px PNGs plus a maskable 512 px PNG with the artwork inside the safe zone | Static files |
| `src/app/api/photos` | Lists the household's picked photos (an empty list when none are picked) | `GET` → `{ photos: Photo[] }` |
| `src/app/api/photos/[id]` | Reads one of the household's photo copies from private Blob storage and decrypts it. 404 for another household's photo; cached by the browser for a year (a copy never changes) | `GET` → image |
| `src/app/api/lists/status` | Marks an item done, or open again for Undo, for the owner and paired tablets (#78). Only on the household's chosen lists, only the task's status; same-origin requests only (the `Origin` header must match); rate-limited per household and per IP address; drops the list's cache | `POST { listId, taskId, completed }` → `{ ok: true }`; 400 bad body, 403 other origin, 404 not on a chosen list, 429, 502 (`reconnect: true` for the owner only) |
| `src/app/api/lists` | The household's chosen Google Tasks lists, in order, with their open tasks; tags from the family members in its settings; `notice: "no-lists"` when none are chosen | `GET` → `ListsView`; 502 only when no list loads, or when Google no longer accepts the grant (`reconnect: true` for the owner only) |
| `src/app/api/calendar` | Builds three days from the household's chosen Google calendars through the Calendar API and tags events with the family members in its settings; `notice: "no-calendars"` when none are chosen | `GET ?tz=<IANA>&offset=<0-90>` → `CalendarView`; 400 for a bad `tz` or `offset`; 502 only when no calendar loads, or when Google no longer accepts the owner's grant (the owner's response adds `reconnect: true`; a tablet's doesn't) |
| `src/app/page.tsx` | Reads the household's display settings (or the defaults) and renders the display | `ClientConfig` |
| `next.config.ts` | Security headers on every response (see Security and privacy); hides `X-Powered-By` | HTTP headers |

### Client

| Component | Responsibility |
| --- | --- |
| `Display` | Switches between slideshow and dashboard; idle timer; wake lock; the "session" counter and waking-tap guard (see flows); holds the weather card's latest reading for the tablet's location and passes it to `Slideshow`; polls the lists (every minute) and keeps the items ticked off on this tablet (`useListTicks`), for the dashboard's Lists tab and the slideshow's due note |
| `Slideshow` | Shuffled cross-fading photos (the household's copies, already sized), clock overlay and a weather chip (icon and temperature, top right) once a reading is in; with no photos, just the clock and the chip. Under the chip, a due note ("2 due today", "1 overdue · 2 today") counts open list items due today or overdue on the tablet's own day, from the lists the display already polls, less items ticked off here; hidden when none (#79). The overlays fade out while the dashboard is open |
| `Dashboard` | Clock, weather card, calendar, photos hint icon; with lists chosen, the **Calendar \| Lists** switch (reset to Calendar with the session); a tap on the background (outside cards, the calendar and lists columns, controls and pop-ups) returns to photos |
| `Lists` | One card per chosen list: items ordered by `orderTasks` (dated first, then Google's order, sub-tasks indented), due labels, member badges; tapping ticks an item off through `/api/lists/status`, crossed out with Undo for 5 seconds, then hidden until refreshes stop showing it |
| `Weather` | Location, town name, forecast polling, ad hoc city; pages the days 3 at a time (arrows, swipe, Today; days 8–15 marked less certain); opens `CitySearch` and `HourlyDetail` (on a tapped day's page); reports the current reading for the tablet's own location (never a searched city) through `onLocalWeather`, so the slideshow needs no requests of its own |
| `CitySearch` | Debounced (300 ms, 2+ characters) city search, 8 results |
| `HourlyDetail`, `HourlyChart` | 7-day view in 24-hour pages, opening on page 0 or a tapped day's page; temperature, precipitation and wind charts as hand-drawn SVG; tap/drag and keyboard readout; table view |
| `Agenda` | Calendar polling, paging by offset (arrows, swipe, Today); member legend and calendar legend (with "didn't load" marks); event rows with member badges; opens `EventDetail` |
| `EventDetail` | One event's full details: calendar, when, repeats, who it's for, reminders, location, video link, organizer, guests, notes |
| `MemberBadges` | Initial badges for tagged family members, their colors, and screen-reader names ("For Mia and Leo") |
| `hooks.ts` | `usePolling` (keeps last good data, refreshes when the page becomes visible), `useNow`, `useWakeLock`, `getJson` (on 401 goes to `/pair`: a removed tablet's cookie is cleared with the 401, and `/` would show the homepage) |
| `icons.tsx` | Inline SVG line icons in the text color |
| `PageViews` | Vercel Web Analytics on every page (production builds only): cookieless page-view counts, with query strings and fragments removed before sending |

### Shared logic (`src/lib`, unit-tested in `tests/`)

| Module | Responsibility |
| --- | --- |
| `config.ts`, `photos.ts` | The `ClientConfig` and `Photo` shapes the display receives |
| `googlePhotos.ts` | The Google Photos Picker API: sessions (limited to the room left), picked items (photos only, sized to fit 2560 px), downloading a sized copy with the access token (images only, at most 15 MB) |
| `householdPhotos.ts` | Importing a pick in steps of 6 photos (adding, or replacing and removing what wasn't picked again, with their copies), skipping photos that fail to copy, at most 300 photos; listing copies for the slideshow |
| `photoStore.ts` | Private Vercel Blob storage for copies, keys `households/<id>/<random>`. `encryptedStore` encrypts each copy (and its content type) with `ENCRYPTION_KEY`, bound to its key, before upload; listing a folder (for deletion). Files are write-once: a changed file gets a new key, since Blob's CDN can serve an overwritten file's old content. An in-memory store for tests, which refuses overwrites like Blob does |
| `photoSettings.ts`, `photoChoice.ts` | The settings page's Photos section: what's missing to set it up, whether Photos is connected, how many photos there are; `MAX_PHOTOS` |
| `calendar.ts` | The calendar shapes, HTML-to-text for notes, `MAX_DAY_OFFSET`, the query window, and `buildViewFromEvents`, which sorts events into days in the tablet's time zone |
| `googleCalendar.ts` | The Google Calendar API: refreshing access tokens, the owner's calendar list, events with repeats expanded by Google (all pages), mapping them to `CalendarEvent`, and the caches (access tokens 50 minutes; each calendar's events for about a minute, fetched once for the whole 90-day range so every page and tablet shares it). A refused grant or a missing scope is a `GoogleAccessError` |
| `googleTasks.ts` | The Google Tasks API: the owner's task lists, one page (100) of a list's open tasks, mapping them to `ListTask` (sub-tasks after their parent, due dates as days, member tags), and each list's cache (about a minute). The one write is `setTaskStatus`, which sends only the status (#78); `forgetTasks` drops a list's cache after it |
| `householdLists.ts` | A household's lists: its chosen task lists in order, through its grant. One failing list is marked not loaded; a refused grant fails the whole request |
| `taskListSettings.ts`, `taskListChoice.ts` | The settings page's Lists section: connection state (needs the Tasks scope, not just calendar access), the owner's lists (chosen first), saving a choice (at most 6, only the owner's own lists, names taken from Google) |
| `householdCalendar.ts` | A household's view: its chosen Google calendars in order, through its grant. One failing calendar is marked "didn't load"; a refused grant fails the whole request |
| `calendarSettings.ts`, `calendarChoice.ts` | The settings page's Calendars section: connection state, the owner's calendars (chosen first, in order), saving a choice (at most 6, only the owner's own calendars, names taken from Google) |
| `googleScopes.ts` | The scopes asked for when connecting each Google feature: read-only calendar and Photos Picker scopes, and the Tasks scope (`tasks`, which can write; the app only marks tasks done) |
| `monitoring.ts`, `src/instrumentation.ts` | Server errors (pages, API routes, server actions, the proxy) logged by Next.js's `onRequestError` as one JSON line in Vercel's runtime logs (`"event":"request_error"`): method, path without its query, route, error name, message (300 characters at most) and React's digest. Never headers, cookies or query strings |
| `crypto.ts` | AES-256-GCM encryption with `ENCRYPTION_KEY`: Google refresh tokens, and photo copies bound to their storage key (so a copy moved elsewhere won't decrypt). During a key rotation, values under `ENCRYPTION_KEY_PREVIOUS` still open; `reencryptBytes` moves one to the current key |
| `keyRotation.ts` | `npm run rotate-key` (`scripts/rotate-key.mts`): re-encrypts every Google refresh token, and moves every photo to new files, still under the previous key; reports counts and failures, never values; safe to run again |
| `householdDeletion.ts`, `confirmName.ts` | Deleting a household: its Blob folder, then revoking its Google grant (best effort), then its row, whose cascades remove the rest. The owner confirms by typing the household's name |
| `eventFormat.ts` | Event date/time ranges, reminders and guest summaries for display |
| `family.ts` | Family member parsing (names and nicknames), badge labels, and finding `@Name` tags in event notes |
| `weather.ts` | Forecast request and parsing, weather codes, compass points, place names, city search; day pages, day and range labels, the less-certain cutoff and a day's hourly page |
| `chart.ts` | Axis scales, hour/weekday labels, page titles |
| `dates.ts` | Day keys per time zone, date arithmetic, time-zone validation |
| `db/client.ts` | `getDb()`: a shared `pg` pool from `DATABASE_URL`, created on first use |
| `db/migrate.ts`, `db/migrations/` | Versioned SQL migrations, applied in order, each in a transaction under an advisory lock and recorded in `schema_migrations` with a checksum. Re-running applies nothing; editing an applied file is an error |
| `db/entry.ts` | The only lookups that run before a household is known: an owner by Google account, a device by token hash, and sign-up (household and owner together). Each returns a `HouseholdId`. `authenticateDevice` checks a tablet's token on each request (current, or the one it replaced within 24 hours), rotates it after 30 days and updates `last_seen_at` at most once an hour |
| `deviceToken.ts` | Device tokens: 32 random bytes in the `sd_device` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS, 400 days), stored as SHA-256 hashes; the rotation, grace and last-seen intervals |
| `rateLimit.ts` | Fixed-window rate limits for pairing and sign-in, counted in the `rate_limits` table (shared by every serverless instance; keys are SHA-256 hashes of the limit and the IP address or code). Over a limit: 429 with `Retry-After`, or a "Too many tries" message on the approval form and sign-in page |
| `db/pairing.ts` | Pairing codes, which exist before any household approves them: create a code for a tablet's nonce, check its status, and approve it once. `approvePairing` creates the device in the owner's household and marks the code approved in one transaction, or creates nothing. Only hashes of codes and nonces are stored |
| `devices.ts` | Tablet name rules (trimmed, 1–40 characters, printable) and the "That code didn't match" message |
| `pairing.ts`, `pairingSecrets.ts` | Pairing-code rules shared with the tablet's screen (alphabet, length, 10-minute lifetime, reading typed codes, the approval URL); on the server only, making codes and nonces and hashing them |
| `db/households.ts` | Everything else: household, owner, Google grant, devices, calendars and photos. Every helper takes a `HouseholdId` and every query filters by it |
| `gate.ts`, `gateResponse.ts` | The proxy's decisions, as pure functions; the configuration check; reading the household from the Auth.js session cookie; turning a decision into a response (and stripping any `x-simply-household` or `x-simply-viewer` the browser sent) |
| `household.ts` | `currentHouseholdId()`: the household for this request, and `currentViewer()`: whether it came from the owner's session or a tablet's device token, both from the proxy's headers |
| `settings.ts` | Household settings: validation with a message per field, reading stored settings defensively (bad values fall back to defaults), and turning them into `ClientConfig` and members through `parseFamilyMembers` |
| `householdConfig.ts` | The display's settings for this request: the household's saved settings, or the defaults (`currentClientConfig`, `currentFamilyMembers`) |

## Configuration

Server configuration is environment variables. On Vercel they're set for Production; a change applies on the next deploy. Display settings (family members, units, fallback location, idle and slide time) are per household, on `/settings`, and apply on the display's next reload.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string. Set in production, for the Production environment only, by the Neon Postgres store connected to the Vercel project |
| `AUTH_SECRET` | Yes | Encrypts owner session cookies; at least 32 characters (`openssl rand -base64 32`). Without it, `DATABASE_URL` or the Google client settings, the app answers 503 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth web client for owner sign-in and the calendar grant (#18). Production on Vercel and the owner's `.env.local` only. Redirect URLs: `http://localhost:3000/api/auth/callback/google` and `https://display.cloudful.io/api/auth/callback/google`. The consent screen's authorized domain is `cloudful.io`, verified in Google Search Console (a Domain property, by DNS TXT record); its home page, privacy policy and terms are on `https://display.cloudful.io/`. The Google Cloud project needs the Google Calendar and Google Tasks APIs enabled, and the consent screen lists the `tasks` scope (sensitive) |
| `BLOB_READ_WRITE_TOKEN` | To pick photos | Token of a **private** Vercel Blob store, where copies of picked photos are kept. Vercel sets it when a Blob store is connected to the project; copy it to `.env.local` to pick photos locally. The Google Cloud project also needs the Google Photos Picker API enabled |
| `ENCRYPTION_KEY` | To connect calendars and Google Tasks, and pick photos | Encrypts the owners' Google refresh tokens in the database: 32 random bytes in base64 (`openssl rand -base64 32`). Without it the settings page says calendars can't be connected. Changing it without rotating makes stored grants and photo copies unreadable. To rotate, see [Rotating the encryption key](#rotating-the-encryption-key). Also needed to pick photos |
| `ENCRYPTION_KEY_PREVIOUS` | Only while rotating | The key being replaced. Values encrypted with it still open until `npm run rotate-key` has re-encrypted them; then remove it |

## Deployment

- GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, tests and build on every pull request; `main` is protected and requires that check to pass.
- The Vercel project is connected to the GitHub repository. A merge to `main` builds and deploys production; each pull request gets a preview build behind Vercel's own login.
- Secrets are set for the Production environment only, so preview builds can't read households' data. Preview builds have no database, so they answer 503 except for the homepage and legal pages.
- Vercel's **Redeploy** rebuilds the code of the deployment it's started from. To apply a changed setting, redeploy the newest production deployment (the latest `main`).
- Production's Postgres database is a Neon store and its photo copies are in a private Blob store, both connected to the Vercel project for Production only. The local `.env.local` uses a separate Blob store and its own `ENCRYPTION_KEY`.
- Production migrations are run from a local terminal with Neon's unpooled connection string, before merging code that needs them: `DATABASE_URL='<unpooled URL>' node scripts/db-migrate.mts` (calling `node` directly skips `.env.local`).

## Key data and flows

### Data shapes

- **`Photo`:** the copy's URL (`/api/photos/<id>`), width, height. Copies are already sized for a screen.
- **`CalendarView`:** `{ days: CalendarDay[], calendars: CalendarSource[], notice? }`. `notice: "no-calendars"` means none are chosen; the card then says "No calendars selected" and to choose them in Settings.
- **`CalendarSource`:** `{ index, name, ok }`, one per configured calendar, in configuration order. `ok` is false when it couldn't be loaded this time; `index` matches `CalendarEvent.calendarIndex`, so colors don't shift when a calendar fails.
- **`CalendarDay`:** `{ date: "YYYY-MM-DD", events: CalendarEvent[] }`.
- **`CalendarEvent`:** title, location, calendar name and index (color), all-day flag, start and end (ISO instants, or `YYYY-MM-DD` with an exclusive end for all-day), plain-text description (≤ 4,000 characters), organizer, attendees (≤ 50, each with a reply status), `https` video link, recurring flag, family members tagged with `@Name` (indexes into the household's members; the tags are matched on the server and tag-only lines removed from the notes), reminders (≤ 10; minutes before the start or a fixed instant).
- **`Forecast`:** current conditions, 15 daily entries, and 168 hourly points (temperature, weather code, day/night, chance and amount of precipitation, wind, gusts, direction).
- **`ListsView`:** `{ lists: { id, name, ok, tasks: ListTask[] }[], notice? }` (`id` is Google's list id, which ticking needs), in the chosen order. `notice: "no-lists"` means none are chosen.
- **`ListTask`:** id, title, notes (plain text, tag-only lines removed), due date (`YYYY-MM-DD` or null; Google keeps no due time), parent id for a sub-task (listed after its parent), and member indexes.
- **`ClientConfig`:** temperature unit, fallback location, idle and slide seconds, family members (name and badge label). It contains no secrets.
- **Pairing code:** 6 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (no `0/O`, `1/I/L`), shown as `K7P-4QD` and read in any case, with or without the hyphen. Stored in `pairing_codes` as a SHA-256 hash, with a hash of the tablet's nonce, an expiry 10 minutes out and, once approved, the device it created.

### Refresh

| Data | How often | Where it's cached |
| --- | --- | --- |
| Photo list | Every hour | None (each copy is cached by the browser for a year) |
| Forecast | Every 15 minutes and when the page becomes visible | None |
| Calendar | Every 5 minutes, on every page change, and when the page becomes visible | Each calendar's events are cached in server memory for about a minute per instance, so edits show within a few minutes |
| Lists | Every minute and when the page becomes visible, in both modes, for the Lists tab and the slideshow's due note (#78, #79) | Each list's open tasks are cached in server memory for about a minute, shared by the household's tablets |
| Town name | When the location changes by more than ~1 km | `localStorage` (`sd:place-name:v2`) |
| Last location | Each successful location read (reused for up to 1 h) | `localStorage` (`sd:last-location`) |

### Time zones

- **Calendar:** days are cut in the tablet's time zone, which the browser sends as `tz`. Event times show in the tablet's time zone.
- **Hourly weather:** times are the forecast location's local time (`timezone=auto`), which matters for a searched city. They are formatted without converting to the tablet's time zone.

### Dashboard state and resets

- `Display` keeps a session counter that increases each time the display returns to photos. Pop-ups (city search, hourly view, event details), calendar and weather paging, and the Calendar | Lists switch record the session they were opened in (weather paging also records the place), and only show while it's current. So returning to photos resets everything without effects that reset state.
- `Display` also exposes `isWakingTap()`, which is true for 600 ms after the dashboard appears. The dashboard background, the weather card, calendar events, the Calendar | Lists switch and list items ignore taps during that time.
- Pop-ups sit outside the cards in the page structure, so tapping a pop-up's backdrop doesn't count as a tap on the card underneath.
- A tap on the dashboard returns to photos unless it lands inside a card, the calendar or lists column (so swipes between day cards don't leave), a button, link or label, or a pop-up and its backdrop.

### Family member tags

- The household's members (from the **Calendars** tab) become members with lowercase aliases (name plus nicknames). The browser receives only each member's name and badge label (the initial, or two letters where initials clash).
- While building each event, the server looks for `@word` at the start of a word in the plain-text notes. A word matching a member's alias (any case, possessive allowed) tags the event; unknown words and email addresses are left alone.
- A notes line made up only of tags is removed; a tag inside a sentence keeps its word without the `@`. Tags on a repeating event apply to every occurrence.
- An event's `members` are indexes into the household's members, so a member's color stays the same everywhere.

### Reminders

- Reminders are the event's notifications from the Calendar API, or the calendar's default notifications when the event uses them. An email and a pop-up at the same time show once. Google's default notifications for all-day events aren't available through the API, so an all-day event left on the defaults shows none.
- The browser words them for display: "15 minutes before" for timed events, a time on a day for all-day events ("9:00 AM the day before"), or a date and time for fixed reminders.

### Owner sign-in

```mermaid
sequenceDiagram
  participant B as Owner's browser
  participant P as proxy.ts
  participant A as Auth.js
  participant G as Google
  participant D as Postgres
  B->>P: GET /account (no session)
  P-->>B: 307 to /signin
  B->>A: Sign in with Google (server action)
  A-->>B: Redirect to Google (openid email)
  B->>G: Choose account, consent
  G-->>A: /api/auth/callback/google with a code
  A->>G: Exchange code, check the ID token
  A->>D: signInOwner: find or create the household
  A-->>B: Encrypted session cookie (householdId), redirect to /account
  B->>P: GET /account (session)
  P->>P: Decode the session, set x-simply-household
  P-->>B: Page for that household only
```

- Only Google accounts whose email Google has verified can sign in.
- The session cookie is an encrypted JWT (`AUTH_SECRET`), `HttpOnly`, `SameSite=Lax`, and `Secure` over HTTPS. It lasts 30 days.
- The proxy removes any `x-simply-household` header the browser sends, then sets it from the session. Pages and routes read it with `currentHouseholdId()` and pass it to the household-scoped helpers.
- Sign-out clears the cookie. Sessions aren't stored on the server, so a copied cookie works until it expires.

### Picking photos

```mermaid
sequenceDiagram
  participant O as Owner's settings page
  participant S as Server
  participant G as Google Photos Picker
  participant B as Vercel Blob
  O->>S: Add photos / Replace photos
  S->>G: Create a session (at most the room left)
  O->>G: Picker opens in a new tab; owner picks, then Done
  loop Every few seconds, then step by step
    O->>S: importPicked(session)
    S->>G: Session done? List picked items
    S->>G: Download up to 6 photos (=w2560-h2560)
    S->>B: Encrypt each, store privately under households/<id>/
  end
  S->>G: Delete the session
  Note over O,S: Tablets get /api/photos/<id> from the server
```

- **Connect Google Photos** asks for `photospicker.mediaitems.readonly` the same way calendars are connected, added to what was granted before, so one refresh token covers both. The Picker only ever gives access to the photos the owner picks.
- Picker links stop working after about an hour, so each picked photo is copied once, at most 2560 px on its longer side, into a private Blob store, encrypted first with `ENCRYPTION_KEY` (AES-256-GCM, bound to the copy's storage key), so the store holds only ciphertext: neither the Blob token nor the Vercel dashboard shows a photo. Tablets read the copies through `/api/photos/<id>`, which decrypts them, behind the gate, so the content policy needs no new host (`img-src 'self'`).
- **Add photos** keeps what's there and copies only new picks; **Replace photos** keeps photos picked again and removes the rest, with their copies, once the new pick is copied. A household has at most 300 photos.
- Changes made later in Google Photos don't reach the display; picking again does. Tablets re-read the list hourly, or on reload.
- Copies stay with the household until replaced, and are deleted with the household (see [Deleting a household](#deleting-a-household)).

### Connecting calendars

- Sign-in asks only for `openid email`. On the settings page, **Connect Google Calendar** signs the owner in again through Auth.js with the read-only scopes `calendar.calendarlist.readonly` and `calendar.events.readonly`, `access_type=offline` and `prompt=consent`, so Google returns a refresh token. It uses the same redirect URL as sign-in.
- Auth.js's `jwt` callback stores that refresh token in `google_grants`, encrypted with `ENCRYPTION_KEY`, with the scopes granted. A plain sign-in has no refresh token and leaves the grant alone. If the owner unticks calendar access on Google's consent screen, the grant lacks the scopes and the settings page asks to connect again.
- The owner ticks up to 6 calendars and orders them; they're saved to `calendars` with their position, which sets the legend order and colors. Names come from Google (the owner's own name for a calendar if they set one).
- If Google refuses the grant (revoked, or expired after six months unused), the calendar request answers 502. A tablet keeps its last good calendar with "Calendar may be out of date"; the owner's display adds **Reconnect Google**, and the settings page says access stopped working, with a **Reconnect Google** button. Reconnecting replaces the grant and starts fresh caches.
- Only Google calendars are shown. iCal addresses were planned (#17) but dropped with single-household mode (#31); a calendar from elsewhere can be subscribed to in Google Calendar and then chosen like any other.

### Connecting Google Tasks

- On the settings page's **Lists** tab, **Connect Google Tasks** asks for the `tasks` scope the same way as calendars (#77): added to what was granted before, offline, with consent shown. The grant's stored scopes then include it; without it the tab offers to connect.
- Google has no narrower scope that can mark a task completed, so `tasks` could also create, edit and delete tasks. The app only reads task lists and open tasks, and changes a task's status; nothing else in the code writes to Google Tasks.
- The owner ticks up to 6 lists and orders them; they're saved to `task_lists`. Tasks themselves are never stored: the server reads them when tablets refresh and caches each list for about a minute.
- A refused grant works as for calendars: a tablet keeps its last good lists, and only the owner is told to reconnect.

### Deleting a household

The owner deletes the household from the settings page's **Household** tab, confirming by typing its name. `deleteHouseholdEverywhere`:

1. Deletes every file under `households/<id>/` in Blob storage: copies, thumbnails, and anything left by an interrupted copy. If this fails, nothing else is touched and the owner can try again. With photos but no Blob token configured, it stops before deleting anything.
2. Revokes the owner's refresh token at Google's revoke endpoint, which also ends any access token issued from it. A token Google no longer knows counts as revoked. If Google can't be reached, deletion goes on and the sign-in page tells the owner to remove access on their Google Account permissions page.
3. Deletes the `households` row. The schema's cascades delete its owner, Google grant, devices (and their pairing codes), calendars and photos.

The owner is then signed out. Each tablet's token no longer matches a device, so its next request clears the cookie and sends it to `/pair`. Signing in again creates a new, empty household. Rate-limit counters are keyed by hashed IPs and codes, not households, and expire on their own.

### Rotating the encryption key

1. Generate a new key. Set it as `ENCRYPTION_KEY` and the old key as `ENCRYPTION_KEY_PREVIOUS`, then deploy. The app now opens values under either key and writes new ones with the new key.
2. Run `npm run rotate-key` with the same variables (plus `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN`). It re-encrypts Google refresh tokens in place, and moves each photo still under the old key to new Blob files (copy and thumbnail), points its row at them, then deletes the old files. Blob files are never overwritten: the CDN in front of Blob storage can keep serving a file's old content for up to a month, so a changed file always gets a new key, and the script reads straight from storage (`useCache: false`). Each database update applies only if the value hasn't changed since it was read, so a sign-in or a new pick during the run isn't overwritten. Files no row points at (left by an interrupted copy) are left alone and deleted with their household.
3. When it reports no failures, remove `ENCRYPTION_KEY_PREVIOUS` and deploy. A run that's interrupted or has failures can simply be run again.

### Tablet pairing

```mermaid
sequenceDiagram
  participant T as Tablet
  participant P as proxy.ts
  participant S as /api/pair
  participant D as Postgres
  T->>P: GET /pair (Pair a display on the homepage, or the installed app)
  P-->>T: Pairing screen
  T->>S: POST /start (nonce cookie, if any)
  S->>D: Drop the tablet's unapproved code, store hash(code), hash(nonce), expiry
  S-->>T: K7P-4QD, expiry, Set-Cookie sd_pair (nonce)
  loop Every 3 seconds
    T->>S: POST /status { code } + nonce cookie
    S->>D: Look up hash(code) with hash(nonce)
    S-->>T: waiting / approved / expired
  end
  Note over T: expired → POST /start for a new code
  S->>D: Approved: delete the code, store hash(token) on the device
  S-->>T: approved, Set-Cookie sd_device (token)
  T->>P: GET / with sd_device
  P->>D: authenticateDevice: the device's household (not revoked)
  P-->>T: The display, for that household only
```

- A code that doesn't exist, has expired or belongs to another tablet all answer `expired`, so status checks reveal nothing about other codes. Guessing codes through `/status` is pointless without the code's nonce.
- A code works once: approving it (#24) only succeeds while it's unexpired and unapproved. A code is reused only after its earlier holder's expired unapproved; codes expired over a day ago are deleted when new ones are made.
- The owner approves on `/pair/approve`: `approvePairing` creates the device and marks the code approved together, so a code that's wrong, expired or already used creates nothing. The new device holds a random token hash that no token matches until the tablet picks up its own token.
- Pick-up (`claimPairing`) happens on the status check that finds the code approved: the code is deleted and the device's token hash set in one transaction, so it works once and only for the tablet holding the code's nonce. A device removed before pick-up gets no token.
- Removing a tablet on the Devices page sets `revoked_at`; looking a device up by its token skips revoked devices, so it's refused from its next request: pages go to `/pair` (the cookie is cleared) and APIs answer 401, which makes the display reload into `/pair`.

### Device tokens

- **Rotation:** a request with a token issued over 30 days ago gets a new one in its response; the old one keeps working for 24 hours. Of several requests racing with the old token, one rotates and the others are let through.
- **Missed cookie:** if the old token is still used more than 10 minutes after a rotation (within the 24 hours), the tablet evidently never stored the new token, so it's sent a fresh one and the unused token stops working.
- **Last seen:** `last_seen_at` is written at most once an hour per device.
- An owner session takes precedence over a device token on the same browser.
- Pairing start, status checks and approval are rate-limited (see Security and privacy); the tablet waits out a 429 before trying again.

## Technology choices

| Area | Choice | Reason / constraint |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript | Server routes and UI in one deployable app; first-class on Vercel |
| Weather and place search | Open-Meteo | Free, no key; hourly data in the same request as the forecast |
| Town name | BigDataCloud reverse geocoding | Free, keyless, meant for browser use |
| Charts | Hand-drawn SVG, no chart library | Three small charts; full control over touch readout, labels and colors |
| State | React state and refs only | Small app; no global store needed |
| Lint, types and tests | ESLint (`eslint-config-next`), `tsc`, Vitest | |
| Owner sign-in | Auth.js v5 (`next-auth@5.0.0-beta.32`, pinned) with the Google provider, JWT sessions | Named in the design; sessions need no extra tables. Pinned because v5 is still a beta |
| Database | Postgres (Neon via Vercel suggested), `pg` driver, plain SQL migrations; PGlite in tests | `pg` works with Neon's pooled connection string from serverless functions. SQL files keep the schema readable and need no code generation. PGlite runs a real Postgres engine inside the tests, so CI needs no database service |
| QR codes | `qrcode-generator` | No dependencies; drawn as one SVG path in React, so no image or inline HTML |
| Hosting | Vercel (Hobby), connected to GitHub | Free; automatic deploys from `main` and preview builds per pull request |

## Cross-cutting requirements

### Security and privacy

- The gate covers every path except Next.js build assets and an exact list of public paths, so a new route is private by default.
- Rate limits, per 10 minutes (generous for normal use: a tablet checks its status 200 times in 10 minutes):
  - new pairing codes: 60 per IP address, 20 per tablet;
  - status checks: 1,200 per IP address, 400 per code;
  - approval attempts: 20 per IP address, 10 per code typed (every attempt counts, so a code can't be guessed);
  - starting Google sign-in: 20 per IP address; the Auth.js routes: 60 per IP address;
  - ticking list items off (and Undo): 300 per household, 300 per IP address.

  The IP address is the first `x-forwarded-for` entry, which Vercel sets; it's used only for these counts.
- Paired tablets send their own device token (32 random bytes, stored only as a SHA-256 hash, rotated after 30 days), which opens only the display and its APIs; removing a tablet revokes its token.
- Picked photos are kept encrypted (AES-256-GCM, `ENCRYPTION_KEY`) in a private Blob store and served only through `/api/photos/<id>`, which checks the photo belongs to the requesting household. Photo access is the Picker scope only: the app never sees the rest of the library.
- Deleting a household deletes its Blob folder and every row it owns, and revokes its Google grant with Google.
- Google refresh tokens are encrypted (AES-256-GCM) with `ENCRYPTION_KEY`, which is kept outside the database. The key can be rotated without downtime (`ENCRYPTION_KEY_PREVIOUS` plus `npm run rotate-key`). Calendar access is read-only, and asked for only when the owner connects calendars. The proxy says whether a request came from the owner or a tablet (`x-simply-viewer`), so only the owner is told to reconnect Google.
- Owners sign in with Google (`openid email` only, verified emails only). Their session is an encrypted cookie, and the proxy, not the browser, decides which household a request is for. Household data is only read through helpers scoped to that household.
- Pairing codes and the tablet's nonce are stored only as hashes. A code is bound to the nonce cookie of the tablet that asked for it, so only that tablet learns whether it was approved.
- Security headers on every response: a Content-Security-Policy listing only the hosts the app uses, no framing (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), `nosniff`, `Referrer-Policy: no-referrer`, a Permissions-Policy allowing only location, and no `X-Powered-By`.
- Requests to Google (each Calendar API, Picker or token request) time out after 10 seconds.
- `npm run dev` listens on this computer only.
- Event notes are flattened to plain text on the server and rendered as text, never as HTML. Only `https://` video links are kept, and they're shown as text, not links.
- `offset` and `tz` are validated before use.
- Coordinates sent to Open-Meteo and BigDataCloud are rounded (forecast to 3 decimals, place lookup to 2).
- Event details include guest names or email addresses. Anyone who can see the tablet can see them.

### Reliability and operations

- **Monitoring (Vercel only, #30):** server errors are JSON lines in the project's runtime logs (Vercel dashboard → Logs, search `request_error`), and page views are in Web Analytics (enabled in the project's Analytics tab). There are no alerts: check the logs during the beta. Hobby keeps runtime logs only briefly; Pro keeps them longer.

- Each client poll keeps the last good data on failure and retries on the next interval or when the page becomes visible.
- Calendars are fetched independently: one that fails is logged and reported in the legend, and the rest still show.
- Requests for a new calendar range or a searched city ignore older responses, so the screen never shows one place's or range's data under another's label.

### Performance and scale

- A few households, each with one owner and a few tablets. Each calendar's events are fetched once for the whole 90-day range and cached for about a minute per server instance, so every page and tablet shares them; a stalled request gives up after 10 seconds.

### Accessibility and compatibility

- Icon-only buttons have accessible names and tooltips. Charts have keyboard readout and a table view, and series are identified by legend and labels as well as color.
- Calendar colors are named in the calendar legend; member badges carry initials and a screen-reader label. Badge colors are validated against the card surface for color-blind separation, with dark letters at ≥ 5.3:1.
- Location and the screen wake lock need HTTPS (or `localhost`).
- Dark theme only, designed for a landscape tablet. It stacks into one column in portrait or below 820 px wide.

## Architectural decisions

| Decision | Status | Rationale / record |
| --- | --- | --- |
| Read photos from a public shared-album link | Superseded (#31) | Replaced by the Photos Picker with stored copies (#28) |
| Read calendars through secret ICS URLs | Superseded (#31) | Replaced by the Google Calendar API (#27); iCal support dropped rather than kept per household |
| Shared-secret cookie auth | Superseded (#31) | Replaced by Google sign-in for owners and paired device tokens for tablets |
| Call keyless weather and place services from the browser | Accepted | No secrets involved; keeps the server small; uses the tablet's own location |
| Hourly data in the main forecast request (7 days, with 15 days of daily data) | Accepted | One request serves the card and the hourly view. Open-Meteo forecasts at most 16 days; 15 makes five full pages of 3, and hour by hour beyond a week isn't worth showing (#75) |
| Hand-drawn SVG charts | Accepted | Avoids a chart dependency for three small charts |
| Calendar paging on the server by day offset | Accepted | Recurrence expansion stays server-side; the browser never receives Google tokens |
| Session counter for dashboard resets | Accepted | Resets pop-ups and paging on return to photos without effects that set state |
| Background tap returns to photos | Accepted | Replaced the "Show photos" button; a small photos icon hints at it |
| Load each calendar independently | Accepted | One broken or slow calendar no longer blanks the others; color indexes stay fixed |
| Family members as `@Name` tags in event descriptions | Accepted | Works without Google accounts for children and keeps titles clean; avoids the duplicate events that one calendar per person would cause |
| Reminders only from the feed's `VALARM` blocks | Superseded (#27) | The Calendar API provides Google's own notifications |
| Strict security headers and a private-by-default gate | Accepted | From the security review: content policy, no framing, exact public paths, request timeouts |
| Vercel Hobby with a public repository | Accepted | Hobby can't deploy private organization repositories; the repository holds no secrets |
| Household mode switched by `DATABASE_URL` | Superseded (#31) | Single-household mode was removed once the family moved over; `DATABASE_URL` is required |
| Household data only through household-scoped helpers | Accepted | A `HouseholdId` type that only `db/entry.ts` produces, and a `household_id` condition in every query, so one household can't read another's rows (#20) |
| Auth.js v5 beta with JWT sessions for owner sign-in | Accepted | The design named Auth.js; chosen over Better Auth and a hand-written flow (#21). No session tables; sign-out can't revoke a copied cookie before it expires |
| Plain SQL migrations and `pg` rather than an ORM | Accepted | Small schema; readable SQL, no generated code, one runtime dependency (#20) |

## Constraints and open questions

### Constraints

- Hosting: Vercel's Hobby plan is for personal, non-commercial use only. A household's own display fits; offering the app to other households needs Pro (#30).
- Google OAuth verification is not yet approved (#30). Until it is, sign-in shows Google's unverified-app warning or, while the consent screen is in Testing, only listed test users can sign in and their grants expire after 7 days.
- Picked photos don't follow later changes in Google Photos; picking again does.
- On an iPad, a web app added to the home screen keeps its own cookies, separate from Safari's. A tablet paired in Safari opens unpaired from its icon, so owners add the site to the home screen first and pair from the icon (#69). Android Chrome shares cookies with its home-screen apps.

### Open questions

- [x] Multi-household product: accounts, device pairing and Google APIs in place of the shared token, ICS feeds and album link. Built in #17–#31; design: [`docs/features/household-accounts.md`](features/household-accounts.md).
