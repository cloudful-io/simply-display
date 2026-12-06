# Implementation Plan: Household accounts and device pairing

## Approval

- Status: Draft
- Approved by:
- Date:

## Source requirements

- `docs/product-requirements.md` sections:
  - PR-5 (Access control), which this replaces for product households;
  - PR-6 (Hosting and deployment);
  - the open question on offering the app to other households.
- Feature document: [`docs/features/household-accounts.md`](../features/household-accounts.md)
- GitHub milestone: **Household accounts and device pairing** (issue numbers are listed with each unit)

## Summary and scope

Let other households use Simply Display:

- owners sign in with Google;
- tablets pair with a short code and get revocable device tokens;
- calendars come from the Google Calendar API;
- photos come from the Google Photos Picker;
- settings live per household in a database.

The work ships in seven phases. Each phase merges to `main` and deploys without breaking the current family's display:

- **Household mode** is on only when a database is configured (`DATABASE_URL`).
- **Single-household mode** (today's `ACCESS_TOKEN` and environment-variable settings) keeps working until Phase 6.

| Phase | Goal | Units | Done when |
| --- | --- | --- | --- |
| 0 | Decisions and setup | 1–3 | Open questions decided; Google sign-in works for test users; privacy policy drafted |
| 1 | Accounts and household settings | 4–6 | An owner signs in and saves settings; single-household mode unchanged |
| 2 | Device pairing | 7–10 | A tablet pairs with a code, uses no access token, and can be revoked |
| 3 | Calendars from the Google Calendar API | 11 | The owner's chosen calendars show, with parity on legend, badges, reminders and paging |
| 4 | Photos from the Google Photos Picker | 12 | The slideshow plays picked photos; the owner can change them later |
| 5 | Launch readiness | 13–14 | Account deletion works; Google approves the app; a 5-household beta runs 2 weeks |
| 6 | Move the first family over | 15 | The first family is a household; old secrets are removed from Vercel |

**Two tracks:** the build (Units 4–12) and the launch paperwork (Units 2, 3 and 14's verification steps) run in parallel, so Google's review isn't waiting on the build, or the build on the review.

## Constraints, dependencies, and risks

### Constraints

- Google OAuth verification is required before anyone outside the test-user list (at most 100 people) can sign in. It needs:
  - a public privacy policy and terms;
  - a verified domain;
  - a demo video of each permission in use.
- Google no longer lets apps read a user's whole photo library. Photos come from the Picker (or uploads).
- Vercel's Hobby plan doesn't allow commercial use, so a paid product needs Pro or another host.
- Single-household mode must keep working, with its tests passing, until Phase 6.

### Dependencies

- A domain and product name (Unit 1) before the Google sign-in screen can be finalised (Unit 2).
- A Postgres database (for example Neon through Vercel) and an auth library (Auth.js suggested).
- A shared store for rate limiting across serverless instances (Upstash Redis or a Postgres counter).

### Risks and unresolved decisions

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Google's review takes weeks or asks for changes | Launch slips | Start paperwork in Phase 0; keep permissions minimal (read-only calendar, Picker) |
| How long the Picker lets the app access chosen photos | Photos disappear from the slideshow | Decide copy versus reference in Unit 1; test in Unit 12 |
| Calendar API quota with many tablets | Throttled calendars | Per-household response cache (Unit 11) |
| Cross-household data leak | Severe privacy breach | Household resolved once in the gate; every query scoped by household id; tests for isolation (Units 4, 9) |
| Two modes add complexity | Bugs in one mode | Mode chosen in one place; both modes covered by tests until Unit 15 removes the old one |

Open decisions, made in Unit 1:

- whether a household can have two owners;
- copying photos versus only referencing them;
- the product name and domain;
- whether to keep iCal support for non-Google calendars.

## Implementation units

### Unit 1: Decide Phase 0 open questions

**Objective:** Resolve the design doc's open questions so later units can start.

**Requirements:** Record a decision and its reason for each:

- co-owners;
- children as profiles or tags;
- copying versus referencing photos;
- the product name and domain;
- iCal support.

**Implementation areas:** `docs/features/household-accounts.md`

**Acceptance criteria**

- [ ] Each open question in the feature doc is answered and moved to a decisions list.
- [ ] Requirements and data model in the feature doc updated to match.

**Dependencies:** None

**Testing and verification:** Review only.

**Documentation impact:** Feature doc updated; status stays Proposed until approved.

Issue: #17

### Unit 2: Set up the Google Cloud project and sign-in screen

**Objective:** Have a working Google OAuth client for development and test users.

**Requirements:**

- A Google Cloud project with the Calendar API and Photos Picker API enabled.
- An OAuth consent screen in testing mode, with the product name, domain and support email.
- Web client credentials, with redirect URLs for local development and production.
- The domain verified in Google Search Console.

**Implementation areas:** Google Cloud console; Vercel environment variables (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, Production only).

**Acceptance criteria**

- [ ] The owner can complete a test sign-in with a test-user account.
- [ ] Credentials are stored only in Vercel environment variables and the owner's local `.env.local`.

**Dependencies:** Unit 1 (name and domain)

**Testing and verification:** A manual sign-in with a test user.

**Documentation impact:** The configuration table in `docs/system-architecture.md`; `.env.example`.

Issue: #18

### Unit 3: Draft the privacy policy and terms

**Objective:** Publish the pages Google's review and users need.

**Requirements:**

- The privacy policy states:
  - what Google data is read (calendars, picked photos) and why;
  - where it's stored, and that tokens are encrypted;
  - how long it's kept, and how deletion works;
  - that data isn't sold or used for ads.
- Terms of service.
- Both pages are public and need no login.

**Implementation areas:** `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`; the public path list in `src/lib/auth.ts`.

**Acceptance criteria**

- [ ] `/privacy` and `/terms` load without a login in both modes.
- [ ] The policy covers Google's Limited Use requirements for user data.

**Dependencies:** Unit 1 (name, photo storage decision)

**Testing and verification:** A public-path unit test; a manual review of the text.

**Documentation impact:** The public paths in `docs/system-architecture.md`.

Issue: #19

### Unit 4: Add the database and household mode switch

**Objective:** Introduce the data store and a single switch between single-household and household mode.

**Requirements:**

- Postgres schema for the tables in the feature doc's data model, with migrations.
- `appMode()` returns `household` when `DATABASE_URL` is set, otherwise `single`.
- All database access goes through helpers that require a household id.

**Implementation areas:**

- `src/lib/db/` (schema, migrations, scoped queries);
- `src/lib/mode.ts`;
- `package.json` scripts for migrations.

**Acceptance criteria**

- [ ] Without `DATABASE_URL`, behaviour and tests are unchanged.
- [ ] Migrations run on a fresh database and are repeatable.
- [ ] A test shows that a query for one household can't return another household's rows.

**Dependencies:** Unit 1

**Testing and verification:** Unit tests for mode selection and query scoping; migrations run against a local Postgres.

**Documentation impact:** The architecture components, configuration and technology tables; `docs/development.md` (local database).

Issue: #20

### Unit 5: Owner sign-in with Google and household creation

**Objective:** Owners sign in with Google; the first sign-in creates their household.

**Requirements:**

- Auth.js with the Google provider, asking for `openid` and `email` only.
- Owner sessions in secure cookies.
- A new owner gets a household.
- `/signin` and sign-out work.

**Implementation areas:**

- `src/app/signin/`;
- `src/app/api/auth/`;
- `src/proxy.ts` (owner sessions, household mode only);
- `src/lib/auth.ts`.

**Acceptance criteria**

- [ ] In household mode, an owner can sign in and out; pages they open are scoped to their household.
- [ ] In single-household mode, `/signin` isn't reachable and the token login is unchanged.

**Dependencies:** Units 2, 4

**Testing and verification:** Unit tests for the gate in both modes; a manual sign-in with a test user.

**Documentation impact:** PR-5 and the security sections; architecture request flow.

Issue: #21

### Unit 6: Household settings page

**Objective:** Move settings from environment variables to a per-household settings page.

**Requirements:**

- Edit family members and nicknames, temperature unit, fallback location, and idle and slide timing.
- Validation matches today's parsing (`parseFamilyMembers`, positive integers).
- `ClientConfig` and member tagging read household settings in household mode, and environment variables in single-household mode.

**Implementation areas:**

- `src/app/settings/`;
- `src/lib/config.ts`;
- `src/app/api/calendar` (members source).

**Acceptance criteria**

- [ ] Saved settings appear on that household's display after a reload.
- [ ] Invalid input is rejected with a clear message.
- [ ] Single-household mode still reads environment variables.

**Dependencies:** Unit 5

**Testing and verification:** Unit tests for settings validation and the config source in both modes.

**Documentation impact:** The configuration table, which notes which settings move to the page in household mode.

Issue: #22

### Unit 7: Pairing codes and the tablet pairing screen

**Objective:** An unpaired tablet shows a short code and QR code and waits for approval.

**Requirements:**

- Codes:
  - 6 characters, no look-alike characters;
  - expire after 10 minutes and work once;
  - stored only as hashes, bound to a random nonce held by the tablet.
- The tablet asks for a fresh code on expiry and checks the pairing status every few seconds.

**Implementation areas:**

- `src/app/pair/` (tablet screen);
- `src/app/api/pair/` (start and status);
- the `pairing_codes` table.

**Acceptance criteria**

- [ ] An unpaired tablet in household mode lands on `/pair` and sees a code and QR code.
- [ ] An expired code is replaced automatically.
- [ ] Status checks reveal nothing about other codes.

**Dependencies:** Unit 4

**Testing and verification:** Unit tests for code generation, expiry and single use.

**Documentation impact:** Architecture request flow and data shapes.

Issue: #23

### Unit 8: Approving a pairing and the Devices page

**Objective:** An owner approves a code, names the tablet, and manages devices.

**Requirements:**

- A signed-in approval page at `/pair/approve`, reached by typing the code or scanning the QR code.
- The owner names the tablet.
- A Devices page lists name, paired date and last seen, with rename and remove.

**Implementation areas:**

- `src/app/pair/approve/`;
- `src/app/devices/`;
- the `devices` table.

**Acceptance criteria**

- [ ] Approving a valid code pairs the waiting tablet within a few seconds.
- [ ] A wrong or expired code shows "That code didn't match".
- [ ] Removing a device takes effect on its next request.

**Dependencies:** Units 5, 7

**Testing and verification:** Unit tests for approval rules; a manual end-to-end test with a phone and the tablet.

**Documentation impact:** PRD user interaction; architecture components.

Issue: #24

### Unit 9: Device tokens in the login gate

**Objective:** Paired tablets authenticate with their own tokens, scoped to one household.

**Requirements:**

- Device tokens:
  - 32 random bytes, stored as hashes;
  - sent as a `Secure`, `HttpOnly`, `SameSite=Lax` cookie.
- The gate resolves the device or owner to a household id for every request.
- Tokens rotate after 30 days, with a 24-hour grace period for the old token.
- `last_seen_at` is updated at most once an hour.
- A revoked device returns to `/pair`.
- Until Units 11 and 12 land, the first household can read calendars and photos from the existing environment variables.

**Implementation areas:**

- `src/proxy.ts`;
- `src/lib/auth.ts`;
- `src/app/api/calendar`, `src/app/api/photos` (household-scoped).

**Acceptance criteria**

- [ ] A paired tablet works with no `ACCESS_TOKEN`.
- [ ] Two households' tablets never see each other's data (isolation test).
- [ ] Rotation and revocation behave as specified.

**Dependencies:** Units 4, 8

**Testing and verification:** Unit tests for the gate in both modes, rotation, revocation and isolation.

**Documentation impact:** Architecture security and request flow; PR-5.

Issue: #25

### Unit 10: Rate limiting for sign-in and pairing

**Objective:** Stop guessing attacks on pairing codes and sign-in.

**Requirements:**

- Limits per IP address and per code on pairing start, status and approval.
- Limits per IP address on sign-in.
- A shared store across serverless instances.

**Implementation areas:**

- `src/lib/rateLimit.ts`;
- the pairing and auth routes.

**Acceptance criteria**

- [ ] Exceeding a limit returns 429 with a retry time.
- [ ] Normal pairing and sign-in are unaffected.

**Dependencies:** Units 7, 8

**Testing and verification:** Unit tests with a fake store.

**Documentation impact:** Architecture security.

Issue: #26

### Unit 11: Calendars from the Google Calendar API

**Objective:** Replace secret iCal addresses with the Google Calendar API for households.

**Requirements:**

- Ask for read-only calendar access when the owner first connects calendars.
- A calendar picker in settings.
- Fetch events with recurring events expanded, and map them to the existing `CalendarEvent` shape, including:
  - reminders, including Google's own notifications;
  - guests;
  - video links;
  - `@Name` member tags.
- Cache each household's calendar responses for about 60 seconds.
- Encrypt refresh tokens at rest.

**Implementation areas:**

- `src/lib/googleCalendar.ts`;
- `src/app/api/calendar`;
- `src/app/settings/`;
- the `google_grants` and `calendars` tables.

**Acceptance criteria**

- [ ] The chosen calendars appear in the legend in the chosen order.
- [ ] Badges, reminders, paging and the "didn't load" handling match today.
- [ ] Notifications set in Google show as reminders.
- [ ] A revoked Google grant shows "Reconnect Google" to the owner and keeps the last good data on the tablet.

**Dependencies:** Units 6, 9

**Testing and verification:** Unit tests mapping API responses (fixtures) to `CalendarEvent`; the existing calendar tests reused for parity.

**Documentation impact:** PR-4, architecture context, data and refresh tables; the known limitation about notifications is resolved for households.

Issue: #27

### Unit 12: Photos from the Google Photos Picker

**Objective:** Replace the shared-album page with photos the owner picks.

**Requirements:**

- A Picker session flow in settings.
- Store references (or copies, per Unit 1) per household.
- The slideshow reads household photos and keeps sizing them for the screen.
- Adding or replacing photos later works.

**Implementation areas:**

- `src/lib/googlePhotos.ts`;
- `src/app/api/photos`;
- `src/app/settings/`;
- the `photos` table;
- storage, if photos are copied.

**Acceptance criteria**

- [ ] The slideshow plays the picked photos.
- [ ] Photos still load after the Picker's access window, or are refreshed before it ends.
- [ ] The content policy allows the photo host used.

**Dependencies:** Units 1, 6, 9

**Testing and verification:** Unit tests for the Picker response mapping; a manual test with real photos over several days.

**Documentation impact:** PR-1, architecture context and constraints; `next.config.ts` content policy.

Issue: #28

### Unit 13: Account deletion and token encryption

**Objective:** Let owners delete their household, and handle the encryption key safely.

**Requirements:**

- Deleting a household removes:
  - its devices, settings, calendars and photos (and copies);
  - stored Google tokens, which are also revoked with Google.
- The encryption key comes from an environment variable and supports rotation (re-encrypt with a new key).

**Implementation areas:**

- `src/app/settings/` (Delete household);
- `src/lib/crypto.ts`;
- `src/lib/db/`.

**Acceptance criteria**

- [ ] After deletion, no rows for the household remain, its tablets return to `/pair`, and its Google grant is revoked.
- [ ] Key rotation re-encrypts every stored token.

**Dependencies:** Units 9, 11, 12

**Testing and verification:** Unit tests for deletion cascades and encryption round trips.

**Documentation impact:** Privacy policy; architecture security.

Issue: #29

### Unit 14: Launch readiness and Google verification

**Objective:** Get the app approved by Google and run a small beta.

**Requirements:**

- Move to Vercel Pro (or another host that allows commercial use).
- Error monitoring and basic usage metrics.
- Submit for Google OAuth verification: demo video, permission justifications, privacy policy, verified domain.
- A beta with about 5 households as test users for 2 weeks.

**Implementation areas:** Vercel project settings; monitoring setup; Google Cloud console.

**Acceptance criteria**

- [ ] Google approves the app for its permissions.
- [ ] The beta households run for 2 weeks with no open blocking bugs.

**Dependencies:** Units 3, 10, 11, 12, 13

**Testing and verification:** The beta, plus a checklist review of Google's requirements.

**Documentation impact:** PR-6 and the constraints (Vercel plan, verification status).

Issue: #30

### Unit 15: Move the first family over and remove the old mode

**Objective:** Make the original family a household, then retire single-household mode.

**Requirements:**

- The family signs in, picks calendars and photos, re-enters members, and pairs each tablet.
- Remove `ACCESS_TOKEN`, `GOOGLE_CALENDAR_ICS_URLS`, `GOOGLE_PHOTOS_ALBUM_URL` and `FAMILY_MEMBERS` from Vercel.
- Remove the single-household code paths, unless Unit 1 decided to keep iCal support.

**Implementation areas:**

- Vercel environment;
- `src/proxy.ts`, `src/lib/auth.ts`, `src/lib/config.ts`;
- `src/lib/calendar.ts` (ICS path), `src/lib/photos.ts`.

**Acceptance criteria**

- [ ] Every family tablet is paired and shows the same calendars, members and photos as before.
- [ ] The old secrets are removed, and the app no longer reads them.
- [ ] Tests cover household mode only (plus iCal if kept).

**Dependencies:** Unit 14

**Testing and verification:** A full manual check on the family tablet; the test suite after removing the old mode.

**Documentation impact:** PR-5, the configuration and deployment sections, and the README setup instructions rewritten for household mode.

Issue: #31

## Out of scope

- Editing calendar events from the tablet.
- Calendar providers other than Google (unless Unit 1 keeps iCal).
- Billing and subscriptions.
- Chores, lists and meal plans.
- Native apps.
