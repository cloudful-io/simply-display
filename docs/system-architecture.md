# System Architecture

## Purpose and scope

A single Next.js application: a client-side display (slideshow + dashboard) and a few server routes that fetch the owner's private data so secrets never reach the browser.

## Context

| Actor or system | Relationship to this system |
| --- | --- |
| Tablet browser | Shows the display; holds the auth cookie; provides location and time zone |
| Google Photos shared album page | Server fetches it to list photo URLs; the browser loads images from `lh3.googleusercontent.com` |
| Google Calendar secret ICS feeds | Server fetches and expands them |
| Open-Meteo | Browser fetches the forecast and searches city names directly (no API key) |
| BigDataCloud reverse geocoding | Browser looks up the town name for the location, rounded to ~1 km (no API key) |

```mermaid
flowchart LR
  T[Tablet browser] -->|/api/photos, /api/calendar| S[Next.js server]
  S --> GP[Google Photos share page]
  S --> GC[Google Calendar ICS]
  T --> OM[Open-Meteo]
  T --> BDC[BigDataCloud reverse geocoding]
  T --> IMG[lh3.googleusercontent.com images]
```

## Components

| Component | Responsibility | Interfaces |
| --- | --- | --- |
| `src/proxy.ts` | Auth gate for every route except `/login` | Cookie `sd_auth` |
| `src/app/api/login` | Checks `ACCESS_TOKEN`, sets cookie | `POST` form `token` |
| `src/app/api/photos` | Lists album photos, cached 1 h in memory | `GET` → `{ photos: Photo[] }` |
| `src/app/api/calendar` | Fetches ICS feeds, expands 3 days | `GET ?tz=<IANA>&offset=<0-90>` → `{ days: CalendarDay[] }` (3 days from today + offset) |
| `src/lib/*` | Pure logic: parsing, agenda building, weather mapping, config | Unit-tested in `tests/` |
| `src/components/*` | Display mode switching, slideshow, dashboard, weather, agenda | React client components |

## Technology choices

| Area | Choice | Reason / constraint |
| --- | --- | --- |
| Framework | Next.js 16 (App Router), TypeScript | Server routes + UI in one deployable app; first-class on Vercel |
| Calendar parsing | `ical-expander` (ical.js) | Handles recurrence rules, EXDATE and overridden occurrences |
| Weather | Open-Meteo | Free, no key |
| Tests | Vitest | |

## Cross-cutting requirements

### Security and privacy
- Album and calendar URLs and `ACCESS_TOKEN` live only in server environment variables.
- The cookie holds a SHA-256 digest of the token, not the token. Comparisons are constant-time.
- Photo image URLs are visible to the browser; they are the same URLs anyone with the album link can see.

### Reliability and operations
- Each client poll keeps the last good data on failure and retries on the next interval or when the page becomes visible.

## Architectural decisions

| Decision | Status | Rationale / record |
| --- | --- | --- |
| Read photos from a public shared-album link | Accepted | Library API no longer reads user albums; Picker API needs manual re-selection |
| Read calendars through secret ICS URLs | Accepted | Avoids OAuth token storage on a serverless host |
| Shared-secret cookie auth | Accepted | Single owner, few devices; cloud-hosted |
