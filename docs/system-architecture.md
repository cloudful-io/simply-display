# System Architecture

## Purpose and scope

A single Next.js application. It has a client-side display (slideshow and dashboard) and a few server routes that fetch the owner's private data, so the album link, calendar addresses and access token never reach the browser. Public, keyless services (weather, place names) are called straight from the browser.

## Context

### Users and external systems

| Actor or system | Relationship to this system |
| --- | --- |
| Tablet browser | Shows the display; holds the auth cookie; provides location and time zone |
| Google Photos shared album page | Server fetches it to list photo URLs; the browser loads the images from `lh3.googleusercontent.com` |
| Google Calendar secret ICS feeds | Server fetches and expands them on every calendar request |
| Open-Meteo forecast (`api.open-meteo.com`) | Browser fetches current, daily (3 days) and hourly (72 hours) weather in one request (no key) |
| Open-Meteo geocoding (`geocoding-api.open-meteo.com`) | Browser searches city names for the ad hoc city search (no key) |
| BigDataCloud reverse geocoding | Browser looks up the town name for the tablet's location, rounded to ~1 km (no key) |

### Context diagram

```mermaid
flowchart LR
  T[Tablet browser] -->|/api/photos, /api/calendar, /api/login| S[Next.js server]
  S --> GP[Google Photos share page]
  S --> GC[Google Calendar ICS feeds]
  T --> OM[Open-Meteo forecast + geocoding]
  T --> BDC[BigDataCloud reverse geocoding]
  T --> IMG[lh3.googleusercontent.com images]
```

## Components

### Server

| Component | Responsibility | Interfaces |
| --- | --- | --- |
| `src/proxy.ts` | Auth gate for every route except Next.js build assets and an exact list of public paths (`/login`, `/api/login`, icons, manifest); pages redirect to `/login`, APIs answer 401 | Cookie `sd_auth` |
| `src/app/login/page.tsx` | Token form | `POST /api/login` |
| `src/app/api/login` | Checks `ACCESS_TOKEN`, sets the cookie (400 days); 503 when the token isn't set up | `POST` form `token` → 303 to `/` or `/login?error=1` |
| `src/app/api/photos` | Lists album photos, cached 1 h in server memory | `GET` → `{ photos: Photo[] }` |
| `src/app/api/calendar` | Fetches all ICS feeds and builds three days | `GET ?tz=<IANA>&offset=<0-90>` → `CalendarView`; 400 for a bad `tz` or `offset`; 502 only when no calendar loads |
| `src/app/page.tsx` | Reads non-secret settings and renders the display | `ClientConfig` |

### Client

| Component | Responsibility |
| --- | --- |
| `Display` | Switches between slideshow and dashboard; idle timer; wake lock; the "session" counter and waking-tap guard (see flows) |
| `Slideshow` | Shuffled cross-fading photos sized to the screen, clock overlay |
| `Dashboard` | Clock, weather card, calendar, photos hint icon; a tap on the background (outside cards, calendar column, controls and pop-ups) returns to photos |
| `Weather` | Location, town name, forecast polling, ad hoc city; opens `CitySearch` and `HourlyDetail` |
| `CitySearch` | Debounced (300 ms, 2+ characters) city search, 8 results |
| `HourlyDetail`, `HourlyChart` | 72-hour view in 24-hour pages; temperature, precipitation and wind charts as hand-drawn SVG; tap/drag and keyboard readout; table view |
| `Agenda` | Calendar polling, paging by offset (arrows, swipe, Today); opens `EventDetail` |
| `EventDetail` | One event's full details |
| `hooks.ts` | `usePolling` (keeps last good data, refreshes when the page becomes visible), `useNow`, `useWakeLock`, `getJson` (sends to `/login` on 401) |
| `icons.tsx` | Inline SVG line icons in the text colour |

### Shared logic (`src/lib`, unit-tested in `tests/`)

| Module | Responsibility |
| --- | --- |
| `auth.ts` | Token digest, constant-time comparison, auth mode (open / locked / misconfigured) |
| `config.ts` | Environment settings: client config and calendar URLs |
| `photos.ts` | Album page parsing, link validation, cache |
| `calendar.ts` | ICS expansion into days, event details, HTML-to-text for notes, `MAX_DAY_OFFSET` |
| `eventFormat.ts` | Event date/time ranges, reminders and guest summaries for display |
| `family.ts` | `FAMILY_MEMBERS` parsing, badge labels, and finding `@Name` tags in event notes |
| `weather.ts` | Forecast request and parsing, weather codes, compass points, place names, city search |
| `chart.ts` | Axis scales, hour/weekday labels, page titles |
| `dates.ts` | Day keys per time zone, date arithmetic, time-zone validation |

## Key data and flows

### Data shapes

- **`Photo`:** base image URL, width, height. The browser appends `=w{width}-h{height}` to get an image sized for the screen.
- **`CalendarView`:** `{ days: CalendarDay[], calendars: CalendarSource[] }`.
- **`CalendarSource`:** `{ index, name, ok }`, one per configured calendar, in configuration order. `ok` is false when its feed couldn't be fetched or read; `index` matches `CalendarEvent.calendarIndex`, so colours don't shift when a calendar fails.
- **`CalendarDay`:** `{ date: "YYYY-MM-DD", events: CalendarEvent[] }`.
- **`CalendarEvent`:** title, location, calendar name and index (colour), all-day flag, start and end (ISO instants, or `YYYY-MM-DD` with an exclusive end for all-day), plain-text description (≤ 4,000 characters), organizer, attendees (≤ 50, each with a reply status), `https` video link, recurring flag, family members tagged with `@Name` (indexes into `FAMILY_MEMBERS`; the tags are matched on the server and tag-only lines removed from the notes), reminders (≤ 10; minutes before the start or a fixed instant; "no alert" placeholders skipped).
- **`Forecast`:** current conditions, 3 daily entries, and 72 hourly points (temperature, weather code, day/night, chance and amount of precipitation, wind, gusts, direction).
- **`ClientConfig`:** temperature unit, fallback location, idle and slide seconds, family members (name and badge label). It contains no secrets.

### Refresh

| Data | How often | Where it's cached |
| --- | --- | --- |
| Photo list | Every hour | Server memory, 1 h per instance |
| Forecast | Every 15 minutes and when the page becomes visible | None |
| Calendar | Every 5 minutes, on every page change, and when the page becomes visible | None. Each request fetches every ICS feed. |
| Town name | When the location changes by more than ~1 km | `localStorage` (`sd:place-name:v2`) |
| Last location | Each successful location read (reused for up to 1 h) | `localStorage` (`sd:last-location`) |

### Time zones

- **Calendar:** days are cut in the tablet's time zone, which the browser sends as `tz`. Event times show in the tablet's time zone.
- **Hourly weather:** times are the forecast location's local time (`timezone=auto`), which matters for a searched city. They are formatted without converting to the tablet's time zone.

### Dashboard state and resets

- `Display` keeps a session counter that increases each time the display returns to photos. Pop-ups (city search, hourly view, event details) and calendar paging record the session they were opened in, and only show while it's current. So returning to photos resets everything without effects that reset state.
- `Display` also exposes `isWakingTap()`, which is true for 600 ms after the dashboard appears. The dashboard background, the weather card and calendar events ignore taps during that time.
- Pop-ups sit outside the cards in the page structure, so tapping a pop-up's backdrop doesn't count as a tap on the card underneath.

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

## Cross-cutting requirements

### Security and privacy

- Album and calendar URLs and `ACCESS_TOKEN` live only in server environment variables.
- The cookie holds a SHA-256 digest of the token, not the token. Comparisons are constant-time.
- There is no limit on login attempts, so the token must be long: one under 24 characters, or the old example placeholder, makes the app refuse every request.
- The gate covers every path except Next.js build assets and an exact list of public paths, so a new route is private by default.
- Security headers on every response: a Content-Security-Policy listing only the hosts the app uses, no framing (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), `nosniff`, `Referrer-Policy: no-referrer`, a Permissions-Policy allowing only location, and no `X-Powered-By`.
- Requests to Google (album and each calendar feed) time out after 10 seconds.
- `npm run dev` listens on this computer only.
- Photo image URLs are visible to the browser; they're the same URLs anyone with the album link can see.
- Event notes are flattened to plain text on the server and rendered as text, never as HTML. Only `https://` video links are kept, and they're shown as text, not links.
- `offset` and `tz` are validated before use. Album and calendar URLs must be `https` (and the album URL must be a Google Photos link).
- Coordinates sent to Open-Meteo and BigDataCloud are rounded (forecast to 3 decimals, place lookup to 2).
- Event details include guest names or email addresses. Anyone who can see the tablet can see them.

### Reliability and operations

- Each client poll keeps the last good data on failure and retries on the next interval or when the page becomes visible.
- Calendar feeds are fetched and read independently: one that fails is logged and reported in the legend, and the rest still show.
- Requests for a new calendar range or a searched city ignore older responses, so the screen never shows one place's or range's data under another's label.

### Performance and scale

- One owner and a few devices. Each calendar request fetches every ICS feed, with no server cache.
- Recurring events expand only up to the requested window (at most 95 days ahead), with no iteration cap.

### Accessibility and compatibility

- Icon-only buttons have accessible names and tooltips. Charts have keyboard readout and a table view, and series are identified by legend and labels as well as colour.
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

## Constraints and open questions

### Constraints

- The Google Photos share page format is unofficial and may change; only about the first 300 photos load.
- The photo cache lives in server memory, so each serverless instance fetches the album separately.

### Open questions

- [ ] Cancelled occurrences of repeating events are not filtered out of the calendar.
- [ ] Should calendar feeds be cached briefly on the server if more devices or calendars are added?
