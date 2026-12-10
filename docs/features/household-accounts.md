# Household accounts and device pairing

## Status

Proposed

## Summary

Simply Display today serves one family. One shared `ACCESS_TOKEN` gates the site, and the album link, calendar addresses and family members are environment variables. To offer it as a product to many households, it needs:

- **Accounts for people.** A household owner signs in with Google. The same sign-in grants read access to their calendars and lets them pick photos.
- **Pairing for tablets.** A tablet shows a short code; the owner approves it from their phone. Each tablet then holds its own revocable device token. Nobody types a secret on the tablet.
- **Per-household data.** Settings, calendars, photos and members belong to a household, and every request is limited to that household.

The shared token goes away for product households. Google calendars and picked photos become the main sources; secret iCal addresses and shared-album links stay as optional per-household settings instead of environment variables. The current single-family deployment keeps working until it's migrated (see [Migration](#migration)).

## Requirements

### Accounts

- An owner can sign up and sign in with Google. No passwords are stored.
- A household has exactly one owner. Another adult's Google calendar is shown by sharing it with the owner's Google account (see [Decisions](#decisions)).
- An owner can delete their household. That removes its devices, settings, stored Google tokens, iCal addresses and stored photo copies.

### Devices

- An unpaired tablet that opens the site shows a pairing screen with a short code (for example `K7P-4QD`) and a QR code linking to the approval page.
- An owner who is signed in on another device approves the code and names the tablet (for example "Kitchen tablet").
- The tablet then receives a device token and shows the dashboard without reloading.
- Pairing codes:
  - expire after 10 minutes;
  - can be used once;
  - are case-insensitive and avoid look-alike characters (no `0/O`, `1/I/L`).
- The owner sees a **Devices** list showing each tablet's name, when it was paired and when it was last seen. They can rename a tablet or revoke it.
- A revoked tablet loses access on its next request and returns to the pairing screen.
- A paired tablet stays signed in indefinitely while it's in use. Its token is rotated quietly, so a copied token eventually stops working.

### Data sources

- **Calendars:** the owner picks calendars from their Google account; each picked calendar appears in the legend. Events, reminders and Google's own notifications come from the Google Calendar API.
- **Other calendars:** the owner can also add a secret iCal address for a calendar outside Google (Apple iCloud, Outlook). It appears in the legend like any other calendar and uses today's iCal parser.
- **Photos:** the owner picks photos with the Google Photos Picker. Picker links expire after about an hour, so the app stores screen-sized copies. Picking again adds or replaces photos; changes made later in Google Photos (new photos in an album, deletions) don't reach the app.
- **Shared album (optional):** the owner can also add a public shared-album link, as today. It updates on its own, but it reads an unofficial page and may stop working without notice.
- **Weather and location:** unchanged. These run in the browser with no keys.

### Settings

The settings that are environment variables today move to a settings page, per household:

- family members and nicknames (still used as `@Name` tags on events; no child profiles);
- temperature unit;
- fallback location;
- idle and slide timing.

### Security and privacy

- Every API request is resolved to one household (from a device token or an owner session). Data from another household is never returned.
- Google refresh tokens and secret iCal addresses are encrypted at rest with a key held outside the database.
- Device tokens and pairing codes are stored only as hashes.
- Pairing and sign-in endpoints are rate-limited per IP address and per code.
- The app asks Google only for read-only calendar access and the Photos Picker. It never asks for write access.

## User interaction

### First-time setup (owner)

1. On their phone or computer, the owner opens the site, chooses **Sign in with Google**, and grants read access to their calendars.
2. They choose which calendars to show and pick photos in the Google Photos Picker.
3. They add family members and nicknames, and confirm the temperature unit.
4. The site shows **Add a tablet**, with instructions to open the site on the tablet.

### Pairing a tablet

```mermaid
sequenceDiagram
  participant T as Tablet
  participant S as Server
  participant P as Owner's phone
  T->>S: Open site (no device token)
  S-->>T: Pairing code K7P-4QD + QR (expires in 10 min)
  T->>S: Poll pairing status
  P->>S: Approve K7P-4QD as "Kitchen tablet" (signed in)
  S-->>T: Device token (HttpOnly cookie), household id
  T->>S: Load dashboard
```

States the tablet shows:

| State | What the tablet shows |
| --- | --- |
| Waiting | The code, the QR code, and "Open display.cloudful.io/pair/approve on your phone" (the site's own address) |
| Code expired | A new code is shown automatically |
| Approved | Switches to the slideshow |
| Revoked later | Returns to the pairing screen with a new code |
| Offline | The last good dashboard and slideshow, with the existing "may be out of date" notes |

### Managing devices

The owner's **Devices** page lists each tablet with its name, when it was paired and when it was last seen. Each tablet has **Rename** and **Remove** buttons. Removing a tablet takes effect on its next request.

### Errors

| Error | What the user sees |
| --- | --- |
| Google access revoked or expired | The dashboard shows "Reconnect Google" to the owner (not on the tablet); the tablet keeps the last good data and a "may be out of date" note. |
| No calendars picked | The calendar card shows "No calendars selected", with a hint to use the settings page. |
| No photos picked | The slideshow shows the clock and date on a plain background. |
| Pairing code mistyped | "That code didn't match", with a limited number of attempts. |

## Technical behavior

### Data model (minimum)

| Table | Key fields |
| --- | --- |
| `households` | id, name, created_at, settings (JSON: members, units, fallback location, timing, shared-album link) |
| `owners` | id, household_id (unique: one owner per household), google_sub, email, created_at |
| `google_grants` | owner_id, encrypted_refresh_token, scopes, updated_at |
| `devices` | id, household_id, name, token_hash, created_at, last_seen_at, revoked_at |
| `pairing_codes` | code_hash, device_nonce, expires_at, approved_device_id, attempts |
| `calendars` | household_id, source (`google` / `ical`), google_calendar_id or encrypted_ical_url, display_name, position (colour index) |
| `photos` | household_id, picker_media_id, storage_key (the stored screen-sized copy), width, height, position, picked_at |

### Request flow

- `src/proxy.ts` accepts either an owner session or a device token, and attaches the household id to the request. Requests with neither go to `/pair` (tablets) or `/signin` (people).
- The `/api/calendar` and `/api/photos` routes read the household id and that household's settings, never environment variables.
- Calendar events come from the Google Calendar API's events list (with recurring events expanded), mapped to the existing `CalendarEvent` shape. The colour legend, member badges, reminders and paging stay as they are.
- Cache each household's calendar responses briefly (for example 60 seconds). This keeps Google API quota use down when several tablets refresh at once.

### Device tokens

- A token is 32 random bytes, sent as a `Secure`, `HttpOnly`, `SameSite=Lax` cookie. The server stores only its SHA-256 hash.
- Rotation: a request with a token older than 30 days gets a new token. The old one stays valid for 24 hours, so a tablet that misses the response isn't locked out. If the old token is still in use more than 10 minutes after the rotation, the tablet is sent a fresh token (requests made alongside the rotating one are just let through).
- `last_seen_at` is updated at most once an hour per device.

### Google integration

- **OAuth:** authorization-code flow with offline access, so the server can refresh tokens. Scopes:
  - `openid` and `email`;
  - `calendar.readonly`, or the narrower `calendar.events.readonly` plus `calendar.calendarlist.readonly`;
  - the Photos Picker scope.
- **Verification:** read-only calendar scopes are "sensitive", so a public launch needs Google's OAuth verification. That requires:
  - a privacy policy;
  - terms of service;
  - a verified domain;
  - a demo video of each scope in use.

  Before verification, testing is limited to 100 test users.
- **Photos:** the Picker returns the media items the user chose, with links that expire after about an hour. The server downloads each one once, stores a screen-sized copy, and serves the slideshow from those copies. The Picker can't watch an album for changes, so new photos need another pick. A household's shared-album link, if set, is read the way it is today.

### Technology (suggested)

| Area | Suggestion | Why |
| --- | --- | --- |
| Auth | Auth.js (NextAuth) with the Google provider | Works with the App Router; no extra vendor |
| Database | Postgres (Neon via Vercel) | Free tier; fits Vercel |
| Encryption | AES-GCM with a key in an environment variable | Refresh tokens unreadable from a database dump |
| Rate limiting | Upstash Redis or a Postgres-based counter | Shared across serverless instances |
| Photo storage | Vercel Blob (private), one folder per household | Picker links expire; copies are deleted with the household |

## Migration

1. Keep the current environment-variable mode as a **single-household mode**. If `ACCESS_TOKEN` is set and no database is configured, the app behaves exactly as it does today.
2. Ship accounts and pairing behind database configuration. The owner's family becomes the first household: sign in with Google, pick calendars and photos, re-enter family members, then pair each tablet.
3. Once every tablet is paired, remove `ACCESS_TOKEN`, `GOOGLE_CALENDAR_ICS_URLS`, `GOOGLE_PHOTOS_ALBUM_URL` and `FAMILY_MEMBERS` from the deployment.

## Implementation order

1. Database, households and Google sign-in for owners.
2. Device pairing, the Devices page, and the proxy accepting device tokens.
3. Google Calendar API in place of ICS feeds, with calendar selection.
4. Google Photos Picker in place of the shared-album page.
5. Settings page (members, units, location, timing).
6. Rate limits, a privacy policy and terms, then Google OAuth verification.

Each step can ship on its own while single-household mode keeps working.

## Constraints

- Google OAuth verification is required before anyone outside the test-user list can sign in. It can take several weeks and needs a public privacy policy and a verified domain.
- Google no longer lets apps read a user's whole photo library or albums. Through official APIs, only photos picked through the Picker can be shown, and they don't follow later album changes.
- The shared-album link relies on an unofficial page. It can break without notice and isn't covered by Google's review.
- Vercel's Hobby plan doesn't allow commercial use. A paid product needs the Pro plan or another host.
- Each household's Google API quota use grows with the number of tablets and the refresh rate. That's why calendar responses are cached per household.

## Out of scope

- Editing calendar events from the tablet.
- Other calendar providers' own APIs (Apple iCloud, Outlook); their calendars can be added by iCal address.
- More than one owner per household.
- Child profiles (chores, per-child views); members stay as tags.
- Billing and subscriptions.
- Chores, lists and meal plans.
- Native apps; the product stays a web app added to the home screen.

## Decisions

Decided 2026-12-06 (issue #17).

| Question | Decision | Reason |
| --- | --- | --- |
| More than one owner per household? | No. One owner per household. | Keeps sign-in, permissions and Google grants simple. Another parent shares their Google calendar with the owner's account instead. |
| Kids as profiles or tags? | Tags. Members stay `@Name` tags with badges, edited on the settings page. | Today's tagging works and needs no new data. Profiles can come later if chores or per-child views are added. |
| Copy photos or reference Picker items? | Copy. Store screen-sized copies of picked photos; also allow an optional shared-album link. | Picker links expire after about an hour, so an always-on slideshow needs its own copies. The shared-album link keeps today's self-updating album for owners who want it, accepting that it's unofficial. |
| Product name? | Simply Display. | Already in use; no reason to change. |
| Keep iCal support? | Yes, as an extra source next to the Google Calendar API, with addresses stored encrypted. | Lets households show Apple iCloud and Outlook calendars, reusing today's parser. |
| Product domain? | `display.cloudful.io`, a subdomain of the owner's `cloudful.io` (decided in #18). | Google verification needs a domain the app's owner controls and can verify in Search Console; a shared address like `*.vercel.app` can't be. |

## Open questions

- [x] Domain for the product: `display.cloudful.io` (see [Decisions](#decisions)).

## Related documents

- Implementation plan: [`docs/plans/household-accounts.md`](../plans/household-accounts.md) (GitHub milestone "Household accounts and device pairing", issues #17–#31)
- Requirements: `docs/product-requirements.md` (PR-1 to PR-5; this design replaces PR-5's shared token for product households)
- Architecture: `docs/system-architecture.md`
- API/content contract: not applicable (`docs/package-api.md` and `docs/content-contract.md` are unused templates)
