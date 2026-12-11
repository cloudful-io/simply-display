# System Architecture

## Purpose and scope

A single Next.js application, hosted on Vercel and deployed from GitHub. It has a client-side display (slideshow and dashboard) and a few server routes that fetch the owner's private data, so the album link, calendar addresses and access token never reach the browser. Public, keyless services (weather, place names) are called straight from the browser.

## Context

### Users and external systems

| Actor or system | Relationship to this system |
| --- | --- |
| Tablet browser | Shows the display; holds the auth cookie; provides location and time zone |
| Google Photos shared album page | Single-household mode: server fetches it to list photo URLs; the browser loads the images from `lh3.googleusercontent.com` |
| Google Photos Picker API (`photospicker.googleapis.com`) | Household mode: the owner picks photos in Google's Picker; the server reads the picked items and downloads each once, sized by Google |
| Vercel Blob (private store) | Household mode: the screen-sized copies of picked photos, encrypted, one folder per household; read only by the server |
| Google Calendar secret ICS feeds | Single-household mode: server fetches and expands them on every calendar request |
| Google Calendar API (`www.googleapis.com/calendar/v3`) | Household mode: server lists the owner's calendars and fetches events with their read-only grant, cached a minute per household |
| Google OAuth (`accounts.google.com`, `oauth2.googleapis.com`) | Household mode: owner sign-in, the calendar grant, and refreshing access tokens |
| Open-Meteo forecast (`api.open-meteo.com`) | Browser fetches current, daily (3 days) and hourly (72 hours) weather in one request (no key) |
| Open-Meteo geocoding (`geocoding-api.open-meteo.com`) | Browser searches city names for the ad hoc city search (no key) |
| BigDataCloud reverse geocoding | Browser looks up the town name for the tablet's location, rounded to ~1 km (no key) |

### Context diagram

```mermaid
flowchart LR
  T[Tablet browser] -->|/api/photos, /api/calendar, /api/login| S[Next.js server]
  S --> GP[Google Photos share page]
  S --> PP[Google Photos Picker API, household mode]
  S --> VB[Vercel Blob, encrypted photo copies]
  S --> GC[Google Calendar ICS feeds]
  S --> GCA[Google Calendar API, household mode]
  T --> OM[Open-Meteo forecast + geocoding]
  T --> BDC[BigDataCloud reverse geocoding]
  T --> IMG[lh3.googleusercontent.com images]
```

## Components

### Server

| Component | Responsibility | Interfaces |
| --- | --- | --- |
| `src/proxy.ts` | Gate for every route except Next.js build assets and Vercel's own `/_vercel/` paths (Web Analytics). Single-household mode: the shared token, with an exact list of public paths (`/login`, `/api/login`, `/privacy`, `/terms`, icons, manifest); pages redirect to `/login`. Household mode: an owner session or a paired tablet's device token (cookie `sd_device`, looked up, rotated and touched by `authenticateDevice`), with `/signin`, `/api/auth/*`, `/pair`, `/api/pair/start`, `/api/pair/status`, `/privacy`, `/terms` and icons public; the display (`/`) redirects to `/pair` and other pages to `/signin` (`/pair/approve` adds `?next=` so sign-in comes back to it with the code), and the household id (from the session, or else the device) is passed on in the `x-simply-household` request header. A device token opens the display and its APIs but never the owner's pages (`/account`, `/settings`, `/devices`, `/pair/approve`); a paired tablet on `/pair` goes back to `/`; a token that no longer works is cleared. APIs answer 401 in both. Decisions are in `src/lib/gate.ts` | Cookie `sd_auth`, or the Auth.js session cookie, or `sd_device` |
| `src/auth.ts` | Auth.js v5 configuration: Google provider (`openid email`), encrypted JWT sessions (30 days) holding the household id, which the first sign-in creates | Auth.js |
| `src/app/api/auth/[...nextauth]` | Auth.js routes (sign-in, Google callback, sign-out, session); 404 in single-household mode | Auth.js |
| `src/app/signin/page.tsx`, `src/app/account/page.tsx` | "Sign in with Google" (afterwards it returns to `?next=` only if that's the approval page, otherwise `/account`); the owner's household with links to settings, devices and pairing, and a sign-out button. After a household is deleted, the sign-in page says so (`?deleted=`), and links to Google's permissions page if revoking failed. Household mode only (404 otherwise) | Server actions |
| `src/app/settings/` | The household's settings, in four tabs (the hash names the tab: `#calendars`, `#photos`, `#weather`, `#household`). **Calendars**: connect Google Calendar, or reconnect it; tick up to 6 of the owner's calendars and put them in order (with a filter when there are many); family members and nicknames. **Photos**: connect Google Photos, pick or replace photos, thumbnails of the copies; slideshow timing. **Weather**: units and fallback location. **Household**: delete the household, confirmed by typing its name. Members, weather and timing each save on their own, keeping the other parts as saved. Settings validate like the environment variables, but report problems instead of skipping them; other stored settings are kept. Household mode only (404 otherwise) | Server actions `connectCalendars`, `saveCalendars`, `connectPhotos`, `startPicking`, `importPicked`, `saveSettings`, `deleteHouseholdAction` |
| `src/app/pair/` | The unpaired tablet's screen: a pairing code, a QR code for the approval page, and a fresh code when it expires. Checks every 3 seconds whether the code was approved, then opens the display. Household mode only (404 otherwise) | `/api/pair/start`, `/api/pair/status` |
| `src/app/pair/approve/` | The owner approves a tablet's code (typed, or filled in from the QR code's `?code=`) and names it. A wrong, expired or used code says "That code didn't match". Signed-out owners sign in first and come back with the code. Household mode only (404 otherwise) | Server action `approveTablet` |
| `src/app/devices/` | The household's tablets that haven't been removed: name, paired date and last seen (in the owner's time zone), with **Rename** and **Remove** (which revokes the device). Household mode only (404 otherwise) | Server actions `renameTablet`, `removeTablet` |
| `src/app/api/pair/start` | A new 10-minute code for this tablet, replacing any unapproved one it had. Sets the tablet's nonce cookie `sd_pair` (random, `HttpOnly`, `SameSite=Strict`, path `/api/pair`), keeping an existing one | `POST` → `{ code: "K7P-4QD", expiresAt }` |
| `src/app/api/pair/status` | Whether the tablet's code was approved. Only the tablet holding the code's nonce gets a real answer | `POST { code }` → `{ status: "waiting" \| "approved" \| "expired" }` |
| `src/app/login/page.tsx` | Token form | `POST /api/login` |
| `src/app/privacy/page.tsx`, `src/app/terms/page.tsx` | Static privacy policy and terms (drafts pending legal review), public in every auth mode | None |
| `src/app/api/login` | Checks `ACCESS_TOKEN`, sets the cookie (400 days); 503 when the token isn't set up | `POST` form `token` → 303 to `/` or `/login?error=1` |
| `src/app/api/photos` | Single-household mode: lists album photos, cached 1 h in server memory. Household mode: lists the household's picked photos (an empty list when none are picked) | `GET` → `{ photos: Photo[] }` |
| `src/app/api/photos/[id]` | Household mode: reads one of the household's photo copies from private Blob storage and decrypts it. 404 for another household's photo; cached by the browser for a year (a copy never changes) | `GET` → image |
| `src/app/api/calendar` | Builds three days and tags events with family members. Single-household mode: fetches every ICS feed in `GOOGLE_CALENDAR_ICS_URLS`. Household mode: the household's chosen Google calendars through the Calendar API, with members from its settings; `notice: "no-calendars"` when none are chosen | `GET ?tz=<IANA>&offset=<0-90>` → `CalendarView`; 400 for a bad `tz` or `offset`; 502 only when no calendar loads, or when Google no longer accepts the owner's grant (the owner's response adds `reconnect: true`; a tablet's doesn't) |
| `src/app/page.tsx` | Reads non-secret settings (environment variables, or the household's settings in household mode) and renders the display | `ClientConfig` |
| `next.config.ts` | Security headers on every response (see Security and privacy); hides `X-Powered-By` | HTTP headers |

### Client

| Component | Responsibility |
| --- | --- |
| `Display` | Switches between slideshow and dashboard; idle timer; wake lock; the "session" counter and waking-tap guard (see flows) |
| `Slideshow` | Shuffled cross-fading photos sized to the screen (album photos are requested at the screen's size; household copies are already sized), clock overlay; with no photos, just the clock |
| `Dashboard` | Clock, weather card, calendar, photos hint icon; a tap on the background (outside cards, calendar column, controls and pop-ups) returns to photos |
| `Weather` | Location, town name, forecast polling, ad hoc city; opens `CitySearch` and `HourlyDetail` |
| `CitySearch` | Debounced (300 ms, 2+ characters) city search, 8 results |
| `HourlyDetail`, `HourlyChart` | 72-hour view in 24-hour pages; temperature, precipitation and wind charts as hand-drawn SVG; tap/drag and keyboard readout; table view |
| `Agenda` | Calendar polling, paging by offset (arrows, swipe, Today); member legend and calendar legend (with "didn't load" marks); event rows with member badges; opens `EventDetail` |
| `EventDetail` | One event's full details: calendar, when, repeats, who it's for, reminders, location, video link, organizer, guests, notes |
| `MemberBadges` | Initial badges for tagged family members, their colours, and screen-reader names ("For Mia and Leo") |
| `hooks.ts` | `usePolling` (keeps last good data, refreshes when the page becomes visible), `useNow`, `useWakeLock`, `getJson` (on 401 reloads `/`, so the proxy sends it to `/login` or, for a removed tablet, `/pair`) |
| `icons.tsx` | Inline SVG line icons in the text colour |
| `PageViews` | Vercel Web Analytics on every page (production builds only): cookieless page-view counts, with query strings and fragments removed before sending |

### Shared logic (`src/lib`, unit-tested in `tests/`)

| Module | Responsibility |
| --- | --- |
| `auth.ts` | Token digest, constant-time comparison, auth mode (open / locked / misconfigured, including the minimum token length), exact list of public paths (`/login`, `/api/login`, `/privacy`, `/terms`, icons, manifest) |
| `config.ts` | Environment settings: client config (including family members), calendar URLs, family members with nicknames |
| `photos.ts` | Album page parsing, link validation, cache, 10-second request timeout; the `Photo` shape |
| `googlePhotos.ts` | The Google Photos Picker API: sessions (limited to the room left), picked items (photos only, sized to fit 2560 px), downloading a sized copy with the access token (images only, at most 15 MB) |
| `householdPhotos.ts` | Importing a pick in steps of 6 photos (adding, or replacing and removing what wasn't picked again, with their copies), skipping photos that fail to copy, at most 300 photos; listing copies for the slideshow |
| `photoStore.ts` | Private Vercel Blob storage for copies, keys `households/<id>/<random>`. `encryptedStore` encrypts each copy (and its content type) with `ENCRYPTION_KEY`, bound to its key, before upload; listing a folder (for deletion). Files are write-once: a changed file gets a new key, since Blob's CDN can serve an overwritten file's old content. An in-memory store for tests, which refuses overwrites like Blob does |
| `photoSettings.ts`, `photoChoice.ts` | The settings page's Photos section: what's missing to set it up, whether Photos is connected, how many photos there are; `MAX_PHOTOS` |
| `calendar.ts` | Fetching feeds independently (10-second timeout each), ICS expansion, event details and reminders, HTML-to-text for notes, member tagging, `MAX_DAY_OFFSET`; `buildViewFromEvents` sorts any source's events into days |
| `googleCalendar.ts` | The Google Calendar API: refreshing access tokens, the owner's calendar list, events with repeats expanded by Google (all pages), mapping them to `CalendarEvent`, and the caches (access tokens 50 minutes; each calendar's events for about a minute, fetched once for the whole 90-day range so every page and tablet shares it). A refused grant or a missing scope is a `GoogleAccessError` |
| `householdCalendar.ts` | A household's view: its chosen Google calendars in order, through its grant. One failing calendar is marked "didn't load"; a refused grant fails the whole request |
| `calendarSettings.ts`, `calendarChoice.ts` | The settings page's Calendars section: connection state, the owner's calendars (chosen first, in order), saving a choice (at most 6, only the owner's own calendars, names taken from Google) |
| `googleScopes.ts` | The read-only calendar scopes asked for when connecting calendars |
| `monitoring.ts`, `src/instrumentation.ts` | Server errors (pages, API routes, server actions, the proxy) logged by Next.js's `onRequestError` as one JSON line in Vercel's runtime logs (`"event":"request_error"`): method, path without its query, route, error name, message (300 characters at most) and React's digest. Never headers, cookies or query strings |
| `crypto.ts` | AES-256-GCM encryption with `ENCRYPTION_KEY`: Google refresh tokens, iCal addresses, and photo copies bound to their storage key (so a copy moved elsewhere won't decrypt). During a key rotation, values under `ENCRYPTION_KEY_PREVIOUS` still open; `reencryptBytes` moves one to the current key |
| `keyRotation.ts` | `npm run rotate-key` (`scripts/rotate-key.mts`): re-encrypts every Google refresh token and iCal address, and moves every photo to new files, still under the previous key; reports counts and failures, never values; safe to run again |
| `householdDeletion.ts`, `confirmName.ts` | Deleting a household: its Blob folder, then revoking its Google grant (best effort), then its row, whose cascades remove the rest. The owner confirms by typing the household's name |
| `eventFormat.ts` | Event date/time ranges, reminders and guest summaries for display |
| `family.ts` | `FAMILY_MEMBERS` parsing, badge labels, and finding `@Name` tags in event notes |
| `weather.ts` | Forecast request and parsing, weather codes, compass points, place names, city search |
| `chart.ts` | Axis scales, hour/weekday labels, page titles |
| `dates.ts` | Day keys per time zone, date arithmetic, time-zone validation |
| `mode.ts` | `appMode()`: `household` when `DATABASE_URL` is set, otherwise `single`. Production runs in household mode; single-household mode remains until #31 removes it |
| `db/client.ts` | `getDb()`: a shared `pg` pool, household mode only. The driver is loaded on first use, so single-household mode never loads or connects to a database |
| `db/migrate.ts`, `db/migrations/` | Versioned SQL migrations, applied in order, each in a transaction under an advisory lock and recorded in `schema_migrations` with a checksum. Re-running applies nothing; editing an applied file is an error |
| `db/entry.ts` | The only lookups that run before a household is known: an owner by Google account, a device by token hash, and sign-up (household and owner together). Each returns a `HouseholdId`. `authenticateDevice` checks a tablet's token on each request (current, or the one it replaced within 24 hours), rotates it after 30 days and updates `last_seen_at` at most once an hour |
| `deviceToken.ts` | Device tokens: 32 random bytes in the `sd_device` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS, 400 days), stored as SHA-256 hashes; the rotation, grace and last-seen intervals |
| `rateLimit.ts` | Fixed-window rate limits for pairing and sign-in, counted in the `rate_limits` table (shared by every serverless instance; keys are SHA-256 hashes of the limit and the IP address or code). Over a limit: 429 with `Retry-After`, or a "Too many tries" message on the approval form and sign-in page |
| `db/pairing.ts` | Pairing codes, which exist before any household approves them: create a code for a tablet's nonce, check its status, and approve it once. `approvePairing` creates the device in the owner's household and marks the code approved in one transaction, or creates nothing. Only hashes of codes and nonces are stored |
| `devices.ts` | Tablet name rules (trimmed, 1–40 characters, printable) and the "That code didn't match" message |
| `pairing.ts`, `pairingSecrets.ts` | Pairing-code rules shared with the tablet's screen (alphabet, length, 10-minute lifetime, reading typed codes, the approval URL); on the server only, making codes and nonces and hashing them |
| `db/households.ts` | Everything else: household, owner, Google grant, devices, calendars and photos. Every helper takes a `HouseholdId` and every query filters by it |
| `gate.ts`, `gateResponse.ts` | The proxy's decisions for both modes, as pure functions; household-mode configuration checks; reading the household from the Auth.js session cookie; turning a decision into a response (and stripping any `x-simply-household` or `x-simply-viewer` the browser sent) |
| `household.ts` | `currentHouseholdId()`: the household for this request, and `currentViewer()`: whether it came from the owner's session or a tablet's device token, both from the proxy's headers |
| `settings.ts` | Household settings: validation with a message per field, reading stored settings defensively (bad values fall back to defaults), and turning them into `ClientConfig` and members through `parseFamilyMembers` |
| `householdConfig.ts` | Where settings come from: environment variables in single-household mode, the household's settings in household mode (`currentClientConfig`, `currentFamilyMembers`) |

## Configuration

Settings are environment variables. On Vercel they're set for Production; a change applies on the next deploy. In household mode, the display settings marked *Settings page* move to `/settings`, saved per household and applied on the display's next reload; the environment variables are then ignored.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ACCESS_TOKEN` | Single-household mode, in production | Shared secret entered once per device on `/login`; at least 24 characters |
| `GOOGLE_PHOTOS_ALBUM_URL` | Single-household mode | Google Photos shared-album link |
| `GOOGLE_CALENDAR_ICS_URLS` | Yes | One or more secret iCal addresses, comma-separated; order sets calendar colours |
| `FAMILY_MEMBERS` | No (*Settings page*) | Members for `@Name` tags, e.g. `Mia,Leo,Dad=Will\|Daddy`; one word per name, nicknames after `=` separated by `\|`; at most 12 |
| `TEMPERATURE_UNIT` | No (*Settings page*) | `fahrenheit` (default) or `celsius`; also sets wind and precipitation units |
| `FALLBACK_LATITUDE`, `FALLBACK_LONGITUDE`, `FALLBACK_LOCATION_NAME` | No (*Settings page*) | Location used when the tablet won't share its own |
| `IDLE_SECONDS` | No (*Settings page*) | Seconds without touches before returning to photos (default 60) |
| `SLIDE_SECONDS` | No (*Settings page*) | Seconds per photo (default 15) |
| `DATABASE_URL` | No | Postgres connection string. Setting it switches on household mode: Google sign-in for owners replaces the shared token. Set in production, for the Production environment only, by the Neon Postgres store connected to the Vercel project |
| `AUTH_SECRET` | In household mode | Encrypts owner session cookies; at least 32 characters (`openssl rand -base64 32`). Without it, or without the Google client settings, household mode answers 503 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | In household mode | Google OAuth web client for owner sign-in and the calendar grant (#18). Production on Vercel and the owner's `.env.local` only. Redirect URLs: `http://localhost:3000/api/auth/callback/google` and `https://display.cloudful.io/api/auth/callback/google`. The consent screen's authorized domain is `cloudful.io`, verified in Google Search Console (a Domain property, by DNS TXT record); its home page, privacy policy and terms are on `https://display.cloudful.io/`. The Google Cloud project needs the Google Calendar API enabled |
| `BLOB_READ_WRITE_TOKEN` | To pick photos (household mode) | Token of a **private** Vercel Blob store, where copies of picked photos are kept. Vercel sets it when a Blob store is connected to the project; copy it to `.env.local` to pick photos locally. The Google Cloud project also needs the Google Photos Picker API enabled |
| `ENCRYPTION_KEY` | To connect calendars (household mode) | Encrypts the owners' Google refresh tokens in the database: 32 random bytes in base64 (`openssl rand -base64 32`). Without it the settings page says calendars can't be connected. Changing it without rotating makes stored grants and photo copies unreadable. To rotate, see [Rotating the encryption key](#rotating-the-encryption-key). Also needed to pick photos |
| `ENCRYPTION_KEY_PREVIOUS` | Only while rotating | The key being replaced. Values encrypted with it still open until `npm run rotate-key` has re-encrypted them; then remove it |

## Deployment

- GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, tests and build on every pull request; `main` is protected and requires that check to pass.
- The Vercel project is connected to the GitHub repository. A merge to `main` builds and deploys production; each pull request gets a preview build behind Vercel's own login.
- Secrets are set for the Production environment only, so preview builds can't read the owner's data.
- Vercel's **Redeploy** rebuilds the code of the deployment it's started from. To apply a changed setting, redeploy the newest production deployment (the latest `main`).
- The production access token (single-household mode) is kept locally in `.vercel/production-access-token` (ignored by git).
- Production runs in household mode. Its Postgres database is a Neon store and its photo copies are in a private Blob store, both connected to the Vercel project for Production only, so preview builds stay in single-household mode. The local `.env.local` uses a separate Blob store and its own `ENCRYPTION_KEY`.
- Production migrations are run from a local terminal with Neon's unpooled connection string, before deploying code that needs them: `DATABASE_URL='<unpooled URL>' node scripts/db-migrate.mts` (calling `node` directly skips `.env.local`).
- To go back to single-household mode, remove `DATABASE_URL` from Production and redeploy. The database is left as it is.

## Key data and flows

### Data shapes

- **`Photo`:** base image URL, width, height. The browser appends `=w{width}-h{height}` to get an image sized for the screen.
- **`CalendarView`:** `{ days: CalendarDay[], calendars: CalendarSource[], notice? }`. `notice: "no-calendars"` (household mode) means none are chosen; the card then says "No calendars selected" and to choose them in Settings.
- **`CalendarSource`:** `{ index, name, ok }`, one per configured calendar, in configuration order. `ok` is false when its feed couldn't be fetched or read; `index` matches `CalendarEvent.calendarIndex`, so colours don't shift when a calendar fails.
- **`CalendarDay`:** `{ date: "YYYY-MM-DD", events: CalendarEvent[] }`.
- **`CalendarEvent`:** title, location, calendar name and index (colour), all-day flag, start and end (ISO instants, or `YYYY-MM-DD` with an exclusive end for all-day), plain-text description (≤ 4,000 characters), organizer, attendees (≤ 50, each with a reply status), `https` video link, recurring flag, family members tagged with `@Name` (indexes into `FAMILY_MEMBERS`; the tags are matched on the server and tag-only lines removed from the notes), reminders (≤ 10; minutes before the start or a fixed instant; "no alert" placeholders skipped).
- **`Forecast`:** current conditions, 3 daily entries, and 72 hourly points (temperature, weather code, day/night, chance and amount of precipitation, wind, gusts, direction).
- **`ClientConfig`:** temperature unit, fallback location, idle and slide seconds, family members (name and badge label). It contains no secrets.
- **Pairing code:** 6 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (no `0/O`, `1/I/L`), shown as `K7P-4QD` and read in any case, with or without the hyphen. Stored in `pairing_codes` as a SHA-256 hash, with a hash of the tablet's nonce, an expiry 10 minutes out and, once approved, the device it created.

### Refresh

| Data | How often | Where it's cached |
| --- | --- | --- |
| Photo list | Every hour | Server memory, 1 h per instance |
| Forecast | Every 15 minutes and when the page becomes visible | None |
| Calendar | Every 5 minutes, on every page change, and when the page becomes visible | Single-household mode: none; each request fetches every ICS feed, and Google may take hours to reflect edits in the feeds. Household mode: each calendar's events are cached in server memory for about a minute per instance, so edits show within a few minutes |
| Town name | When the location changes by more than ~1 km | `localStorage` (`sd:place-name:v2`) |
| Last location | Each successful location read (reused for up to 1 h) | `localStorage` (`sd:last-location`) |

### Time zones

- **Calendar:** days are cut in the tablet's time zone, which the browser sends as `tz`. Event times show in the tablet's time zone.
- **Hourly weather:** times are the forecast location's local time (`timezone=auto`), which matters for a searched city. They are formatted without converting to the tablet's time zone.

### Dashboard state and resets

- `Display` keeps a session counter that increases each time the display returns to photos. Pop-ups (city search, hourly view, event details) and calendar paging record the session they were opened in, and only show while it's current. So returning to photos resets everything without effects that reset state.
- `Display` also exposes `isWakingTap()`, which is true for 600 ms after the dashboard appears. The dashboard background, the weather card and calendar events ignore taps during that time.
- Pop-ups sit outside the cards in the page structure, so tapping a pop-up's backdrop doesn't count as a tap on the card underneath.
- A tap on the dashboard returns to photos unless it lands inside a card, the calendar column (so swipes between day cards don't leave), a button or link, or a pop-up and its backdrop.

### Family member tags

- `FAMILY_MEMBERS` is parsed into members with lowercase aliases (name plus nicknames). The browser receives only each member's name and badge label (the initial, or two letters where initials clash).
- While building each event, the server looks for `@word` at the start of a word in the plain-text notes. A word matching a member's alias (any case, possessive allowed) tags the event; unknown words and email addresses are left alone.
- A notes line made up only of tags is removed; a tag inside a sentence keeps its word without the `@`. Tags on a repeating event apply to every occurrence.
- An event's `members` are indexes into `FAMILY_MEMBERS`, so a member's colour stays the same everywhere.

### Reminders

- Each event's `VALARM` blocks become reminders: minutes before the start (`RELATED=END` is counted from the end), or a fixed instant. `ACTION:NONE` and triggers before 2000 (Apple's "no alert" placeholder) are skipped.
- The browser words them for display: "15 minutes before" for timed events, a time on a day for all-day events ("9:00 AM the day before"), or a date and time for fixed reminders.
- Single-household mode: notifications set in Google Calendar itself are not in the secret iCal feed and can't be shown.
- Household mode: reminders are the event's notifications from the Calendar API, or the calendar's default notifications when the event uses them. An email and a pop-up at the same time show once. Google's default notifications for all-day events aren't available through the API, so an all-day event left on the defaults shows none.

### Owner sign-in (household mode)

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

### Picking photos (household mode)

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
- Copies stay with the household until replaced, and are deleted with the household (see [Deleting a household](#deleting-a-household-household-mode)).

### Connecting calendars (household mode)

- Sign-in asks only for `openid email`. On the settings page, **Connect Google Calendar** signs the owner in again through Auth.js with the read-only scopes `calendar.calendarlist.readonly` and `calendar.events.readonly`, `access_type=offline` and `prompt=consent`, so Google returns a refresh token. It uses the same redirect URL as sign-in.
- Auth.js's `jwt` callback stores that refresh token in `google_grants`, encrypted with `ENCRYPTION_KEY`, with the scopes granted. A plain sign-in has no refresh token and leaves the grant alone. If the owner unticks calendar access on Google's consent screen, the grant lacks the scopes and the settings page asks to connect again.
- The owner ticks up to 6 calendars and orders them; they're saved to `calendars` with their position, which sets the legend order and colours. Names come from Google (the owner's own name for a calendar if they set one).
- If Google refuses the grant (revoked, or expired after six months unused), the calendar request answers 502. A tablet keeps its last good calendar with "Calendar may be out of date"; the owner's display adds **Reconnect Google**, and the settings page says access stopped working, with a **Reconnect Google** button. Reconnecting replaces the grant and starts fresh caches.
- iCal addresses per household (decided in #17) aren't offered yet; only Google calendars are shown in household mode.

### Deleting a household (household mode)

The owner deletes the household from the settings page's **Household** tab, confirming by typing its name. `deleteHouseholdEverywhere`:

1. Deletes every file under `households/<id>/` in Blob storage: copies, thumbnails, and anything left by an interrupted copy. If this fails, nothing else is touched and the owner can try again. With photos but no Blob token configured, it stops before deleting anything.
2. Revokes the owner's refresh token at Google's revoke endpoint, which also ends any access token issued from it. A token Google no longer knows counts as revoked. If Google can't be reached, deletion goes on and the sign-in page tells the owner to remove access on their Google Account permissions page.
3. Deletes the `households` row. The schema's cascades delete its owner, Google grant, devices (and their pairing codes), calendars and photos.

The owner is then signed out. Each tablet's token no longer matches a device, so its next request clears the cookie and sends it to `/pair`. Signing in again creates a new, empty household. Rate-limit counters are keyed by hashed IPs and codes, not households, and expire on their own.

### Rotating the encryption key

1. Generate a new key. Set it as `ENCRYPTION_KEY` and the old key as `ENCRYPTION_KEY_PREVIOUS`, then deploy. The app now opens values under either key and writes new ones with the new key.
2. Run `npm run rotate-key` with the same variables (plus `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN`). It re-encrypts Google refresh tokens and iCal addresses in place, and moves each photo still under the old key to new Blob files (copy and thumbnail), points its row at them, then deletes the old files. Blob files are never overwritten: the CDN in front of Blob storage can keep serving a file's old content for up to a month, so a changed file always gets a new key, and the script reads straight from storage (`useCache: false`). Each database update applies only if the value hasn't changed since it was read, so a sign-in or a new pick during the run isn't overwritten. Files no row points at (left by an interrupted copy) are left alone and deleted with their household.
3. When it reports no failures, remove `ENCRYPTION_KEY_PREVIOUS` and deploy. A run that's interrupted or has failures can simply be run again.

### Tablet pairing (household mode)

```mermaid
sequenceDiagram
  participant T as Tablet
  participant P as proxy.ts
  participant S as /api/pair
  participant D as Postgres
  T->>P: GET / (no session)
  P-->>T: 307 to /pair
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

### Device tokens (household mode)

- **Rotation:** a request with a token issued over 30 days ago gets a new one in its response; the old one keeps working for 24 hours. Of several requests racing with the old token, one rotates and the others are let through.
- **Missed cookie:** if the old token is still used more than 10 minutes after a rotation (within the 24 hours), the tablet evidently never stored the new token, so it's sent a fresh one and the unused token stops working.
- **Last seen:** `last_seen_at` is written at most once an hour per device.
- An owner session takes precedence over a device token on the same browser.
- Pairing start, status checks and approval are rate-limited (see Security and privacy); the tablet waits out a 429 before trying again.

## Technology choices

| Area | Choice | Reason / constraint |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript | Server routes and UI in one deployable app; first-class on Vercel |
| Calendar parsing | `ical-expander` (ical.js) | Handles recurrence rules, EXDATE and moved occurrences |
| Weather and place search | Open-Meteo | Free, no key; hourly data in the same request as the forecast |
| Town name | BigDataCloud reverse geocoding | Free, keyless, meant for browser use |
| Charts | Hand-drawn SVG, no chart library | Three small charts; full control over touch readout, labels and colours |
| State | React state and refs only | Small app; no global store needed |
| Lint, types and tests | ESLint (`eslint-config-next`), `tsc`, Vitest | |
| Owner sign-in | Auth.js v5 (`next-auth@5.0.0-beta.32`, pinned) with the Google provider, JWT sessions | Named in the design; sessions need no extra tables. Pinned because v5 is still a beta |
| Database | Postgres (Neon via Vercel suggested), `pg` driver, plain SQL migrations; PGlite in tests | `pg` works with Neon's pooled connection string from serverless functions. SQL files keep the schema readable and need no code generation. PGlite runs a real Postgres engine inside the tests, so CI needs no database service |
| QR codes | `qrcode-generator` | No dependencies; drawn as one SVG path in React, so no image or inline HTML |
| Hosting | Vercel (Hobby), connected to GitHub | Free; automatic deploys from `main` and preview builds per pull request |

## Cross-cutting requirements

### Security and privacy

- Album and calendar URLs and `ACCESS_TOKEN` live only in server environment variables.
- The cookie holds a SHA-256 digest of the token, not the token. Comparisons are constant-time.
- There is no limit on login attempts, so the token must be long: one under 24 characters, or the old example placeholder, makes the app refuse every request.
- The gate covers every path except Next.js build assets and an exact list of public paths, so a new route is private by default.
- Household mode rate limits, per 10 minutes (generous for normal use: a tablet checks its status 200 times in 10 minutes):
  - new pairing codes: 60 per IP address, 20 per tablet;
  - status checks: 1,200 per IP address, 400 per code;
  - approval attempts: 20 per IP address, 10 per code typed (every attempt counts, so a code can't be guessed);
  - starting Google sign-in: 20 per IP address; the Auth.js routes: 60 per IP address.

  The IP address is the first `x-forwarded-for` entry, which Vercel sets; it's used only for these counts.
- Household mode: paired tablets send their own device token (32 random bytes, stored only as a SHA-256 hash, rotated after 30 days), which opens only the display and its APIs; removing a tablet revokes its token.
- Household mode: picked photos are kept encrypted (AES-256-GCM, `ENCRYPTION_KEY`) in a private Blob store and served only through `/api/photos/<id>`, which checks the photo belongs to the requesting household. Photo access is the Picker scope only: the app never sees the rest of the library.
- Household mode: deleting a household deletes its Blob folder and every row it owns, and revokes its Google grant with Google.
- Household mode: Google refresh tokens are encrypted (AES-256-GCM) with `ENCRYPTION_KEY`, which is kept outside the database. The key can be rotated without downtime (`ENCRYPTION_KEY_PREVIOUS` plus `npm run rotate-key`). Calendar access is read-only, and asked for only when the owner connects calendars. The proxy says whether a request came from the owner or a tablet (`x-simply-viewer`), so only the owner is told to reconnect Google.
- Household mode: owners sign in with Google (`openid email` only, verified emails only). Their session is an encrypted cookie, and the proxy, not the browser, decides which household a request is for. Household data is only read through helpers scoped to that household.
- Pairing codes and the tablet's nonce are stored only as hashes. A code is bound to the nonce cookie of the tablet that asked for it, so only that tablet learns whether it was approved.
- Security headers on every response: a Content-Security-Policy listing only the hosts the app uses, no framing (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), `nosniff`, `Referrer-Policy: no-referrer`, a Permissions-Policy allowing only location, and no `X-Powered-By`.
- Requests to Google (album, each calendar feed, and each Calendar API or token request) time out after 10 seconds.
- `npm run dev` listens on this computer only.
- Photo image URLs are visible to the browser; they're the same URLs anyone with the album link can see.
- Event notes are flattened to plain text on the server and rendered as text, never as HTML. Only `https://` video links are kept, and they're shown as text, not links.
- `offset` and `tz` are validated before use. Album and calendar URLs must be `https` (and the album URL must be a Google Photos link).
- Coordinates sent to Open-Meteo and BigDataCloud are rounded (forecast to 3 decimals, place lookup to 2).
- Event details include guest names or email addresses. Anyone who can see the tablet can see them.

### Reliability and operations

- **Monitoring (Vercel only, #30):** server errors are JSON lines in the project's runtime logs (Vercel dashboard → Logs, search `request_error`), and page views are in Web Analytics (enabled in the project's Analytics tab). There are no alerts: check the logs during the beta. Hobby keeps runtime logs only briefly; Pro keeps them longer.

- Each client poll keeps the last good data on failure and retries on the next interval or when the page becomes visible.
- Calendar feeds are fetched and read independently: one that fails is logged and reported in the legend, and the rest still show.
- Requests for a new calendar range or a searched city ignore older responses, so the screen never shows one place's or range's data under another's label.

### Performance and scale

- One owner and a few devices. Each calendar request fetches every ICS feed in parallel, with no server cache; a stalled feed gives up after 10 seconds.
- Recurring events expand only up to the requested window (at most 95 days ahead), with no iteration cap.

### Accessibility and compatibility

- Icon-only buttons have accessible names and tooltips. Charts have keyboard readout and a table view, and series are identified by legend and labels as well as colour.
- Calendar colours are named in the calendar legend; member badges carry initials and a screen-reader label. Badge colours are validated against the card surface for colour-blind separation, with dark letters at ≥ 5.3:1.
- Location and the screen wake lock need HTTPS (or `localhost`).
- Dark theme only, designed for a landscape tablet. It stacks into one column in portrait or below 820 px wide.

## Architectural decisions

| Decision | Status | Rationale / record |
| --- | --- | --- |
| Read photos from a public shared-album link | Accepted | Library API no longer reads user albums; Picker API needs manual re-selection |
| Read calendars through secret ICS URLs | Accepted | Avoids OAuth token storage on a serverless host |
| Shared-secret cookie auth | Accepted | Single owner, few devices; cloud-hosted |
| Call keyless weather and place services from the browser | Accepted | No secrets involved; keeps the server small; uses the tablet's own location |
| Hourly data in the main forecast request (72 h) | Accepted | One request serves the card and the hourly view |
| Hand-drawn SVG charts | Accepted | Avoids a chart dependency for three small charts |
| Calendar paging on the server by day offset | Accepted | Recurrence expansion stays server-side; the browser never receives feed URLs |
| Session counter for dashboard resets | Accepted | Resets pop-ups and paging on return to photos without effects that set state |
| Background tap returns to photos | Accepted | Replaced the "Show photos" button; a small photos icon hints at it |
| Load each calendar feed independently | Accepted | One broken or slow calendar no longer blanks the others; colour indexes stay fixed |
| Family members as `@Name` tags in event descriptions | Accepted | Works without Google accounts for children and keeps titles clean; avoids the duplicate events that one calendar per person would cause |
| Reminders only from the feed's `VALARM` blocks | Accepted | Google's own notifications would need the Calendar API and OAuth; not worth it for one family |
| Strict security headers and a private-by-default gate | Accepted | From the security review: content policy, no framing, exact public paths, minimum token length, request timeouts |
| Vercel Hobby with a public repository | Accepted | Hobby can't deploy private organization repositories; the repository holds no secrets |
| Household mode switched by `DATABASE_URL` | Accepted | One switch; the single-family deployment keeps working unchanged until it's migrated (#20) |
| Household data only through household-scoped helpers | Accepted | A `HouseholdId` type that only `db/entry.ts` produces, and a `household_id` condition in every query, so one household can't read another's rows (#20) |
| Auth.js v5 beta with JWT sessions for owner sign-in | Accepted | The design named Auth.js; chosen over Better Auth and a hand-written flow (#21). No session tables; sign-out can't revoke a copied cookie before it expires |
| Plain SQL migrations and `pg` rather than an ORM | Accepted | Small schema; readable SQL, no generated code, one runtime dependency (#20) |

## Constraints and open questions

### Constraints

- Hosting: Vercel's Hobby plan is for personal, non-commercial use only. A household's own display fits; offering the app to other households needs Pro (#30).
- Google OAuth verification is not yet approved (#30). Until it is, sign-in shows Google's unverified-app warning or, while the consent screen is in Testing, only listed test users can sign in and their grants expire after 7 days.

- Single-household mode: the Google Photos share page format is unofficial and may change; only about the first 300 photos load. Household mode uses the official Picker instead, but picked photos don't follow later changes to an album.
- The photo cache lives in server memory, so each serverless instance fetches the album separately.

### Open questions

- [ ] Cancelled occurrences of repeating events are not filtered out of the calendar.
- [ ] Should calendar feeds be cached briefly on the server if more devices or calendars are added?
- [ ] Multi-household product: accounts, device pairing and Google APIs in place of the shared token, ICS feeds and album link. Proposed design: [`docs/features/household-accounts.md`](features/household-accounts.md).
