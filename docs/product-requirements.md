# Product Requirements

## Product summary

Simply Display is an always-on web page for a wall or counter tablet. While nobody is using it, it shows a slideshow of photos picked from the household's Google Photos. A touch brings up a dashboard with the local weather and the household's Google Calendars, with each event marked by the family members it involves. From there you can look at the weather hour by hour, check another city's weather, open any event for its details and reminders, and browse the calendar weeks ahead. A tap outside the cards, or a minute without touches, goes back to the photos.

## Goals

- A photo frame that runs unattended for weeks.
- Glanceable weather and upcoming appointments with one tap, and more detail one tap further.
- Personal data (photos, calendar, lists) visible only on the owner's devices.

## Non-goals

- Editing calendar events or tasks, or managing photos, from the display (ticking a task off is the one exception, #78).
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
  - [x] Shows the household's photos, shuffled, with a cross-fade every few seconds (the **Photos** tab's slide time, default 15).
  - [x] Shows the time and date over the photos.
  - [x] Shows the current weather icon and temperature in the top-right corner (#64), from the dashboard's forecast for the tablet's own location (never a searched city), with no extra requests. Hidden until a forecast loads and while the dashboard is open; a failed refresh keeps the last reading.
  - [x] Re-reads the household's photos hourly, so a new pick appears without a reload.
  - [x] The owner connects Google Photos on the settings page and picks photos in Google's Picker (**Add photos** or **Replace photos**, up to 300). The display keeps its own copies, encrypted in private storage, so they still load after the Picker's links expire; later changes in Google Photos need another pick. With no photos picked, the slideshow shows the clock on a plain background.

### PR-2: Dashboard on interaction
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Any touch, key or scroll opens the dashboard.
  - [x] The tap that wakes the dashboard doesn't also press anything on it.
  - [x] The dashboard returns to the slideshow after the **Photos** tab's idle time (default 60 seconds) without interaction, or when you tap the background (anywhere outside the cards, the calendar column and pop-ups). A small photos icon in the bottom corner hints at this.
  - [x] Returning to the slideshow resets the dashboard: pop-ups close, a searched city goes back to the tablet's location, and the calendar goes back to today.
  - [x] Each card has a header icon: weather (or a pin for a searched city) and a calendar page showing the day's date.

### PR-3: Weather
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Uses the tablet's location; falls back to the last known location, then to the fallback location on the **Weather** tab.
  - [x] Shows the town name (e.g. "Evanston, IL", not the metro area "Chicago"), or the fallback location's name when it's used.
  - [x] Shows current conditions (temperature, feels-like, humidity, wind) and a 15-day forecast (high/low, chance of rain), refreshed every 15 minutes, in the household's units (**Weather** tab).
  - [x] A search button finds any city by name (results distinguish same-named places, e.g. "Paris, France" and "Paris, TX"). Picking one shows that city's weather until "My location" is tapped or the display returns to the slideshow.
  - [x] The forecast shows 3 days at a time (#75): arrows or a swipe page through five pages, a **Today** button returns to the first, and the header names the range ("Next 3 days", then "Dec 15 – 17"). Days after today show weekday and date ("Wed 16"). Paging goes back to the first page when the display returns to the slideshow or the city changes, and never opens the hourly view.
  - [x] Days from the eighth on are dimmed and labeled "Less certain beyond 7 days", which screen readers also hear.
  - [x] Tapping anywhere on the weather card (other than its buttons) opens an hourly view for the next 7 days, 24 hours at a time with previous/next arrows. Tapping a day opens it on that day's page; a day beyond the hourly data opens it at now.
  - [x] The hourly view switches between temperature (line, weather icons), chance of precipitation (bars, amount in the readout) and wind speed with gusts (two lines). Tapping or dragging across a chart, or the arrow keys, reads out each hour. A table view lists every hour, including wind direction.
  - [x] Hourly pages share one scale so they compare fairly; times are the location's local time.

### PR-4: Calendar
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Lists events from the household's chosen Google Calendars, three days at a time starting today, in the tablet's time zone. Refreshes every 5 minutes.
  - [x] Includes recurring events (with exclusions and moved occurrences), all-day and multi-day events; colors events by calendar.
  - [x] With more than one calendar, a legend under the day arrows names each calendar (as Google names it) next to its color. With one calendar there's no legend.
  - [x] Family members listed on the **Calendars** tab (with optional nicknames) are tagged on an event by writing `@Name` in its description. Tagged events show each member's initial as a colored badge before the title, a member legend names them, and the event details say who the event is for. Tags are matched case-insensitively, possessives count, email addresses and unknown tags are ignored, and tag-only lines are hidden from the notes.
  - [x] If one calendar can't be loaded, the others still show and the legend marks it "didn't load". Only when every calendar fails does the card show an error.
  - [x] Arrows (or a left/right swipe) step through later days three at a time, up to 90 days ahead; a Today button jumps back. "Today" and "Tomorrow" labels follow the real dates.
  - [x] Tapping an event shows its details: calendar, full date and time, whether it repeats, location, video-call link (as text), organizer, guests with their replies, reminders (e.g. "15 minutes before", "9:00 AM the day before"), and notes (Google's formatting flattened to plain text).
  - [x] The owner connects Google Calendar on the settings page (read-only access, asked for then and not at sign-in), ticks up to 6 calendars and puts them in order. The legend shows them in that order. Events come from the Google Calendar API; notifications set in Google itself show as reminders. With none chosen, the card says "No calendars selected".
  - [x] Only Google calendars are shown; secret iCal addresses aren't supported (#31).
  - [x] If Google access is revoked or expires, tablets keep their last good calendar with "Calendar may be out of date"; the owner sees **Reconnect Google** on the display and on the settings page.

### PR-7: Lists from Google Tasks
- **Priority:** Should
- **Acceptance criteria:**
  - [x] The owner connects Google Tasks on the settings page's **Lists** tab (asked for then, not at sign-in), ticks up to 6 of their task lists and puts them in order (#77). Lists are added and edited in Google Tasks, not in Simply Display.
  - [x] Tablets and the owner read the chosen lists' open tasks (up to 100 per list): title, notes, due date and sub-tasks, with `@Name` tags in the title or notes shown as member badges. Each list is read once a minute at most for all of a household's tablets.
  - [x] If one list can't be loaded, the others still show. If Google access is revoked or expires, tablets keep their last good lists and the owner is told to reconnect.
  - [x] With lists chosen, a **Calendar | Lists** switch tops the dashboard's right-hand column (#78); it goes back to Calendar when the display returns to the slideshow. Without lists chosen there's no switch, just the calendar.
  - [x] Each list is a card. Items with a due date come first, earliest first, labeled **Overdue**, **Today**, **Tomorrow** or the date (in words, not color alone); the rest keep Google's order; sub-tasks are indented under their parent; `@Name` tags show as member badges.
  - [x] Tapping an item ticks it off in Google Tasks: it's crossed out with **Undo** for 5 seconds, then leaves the list. A tick that fails puts the item back with a message. The tap that wakes the dashboard ticks nothing.
  - [x] Tablets check the lists every minute; after a tick the server reads that list afresh.
  - [x] While the photos play, a note under the weather chip says what's due: "2 due today", "1 overdue · 2 today" (#79). It counts open items on the chosen lists against the tablet's own day, updates on refresh and when an item is ticked off, uses no extra requests, and hides when nothing is due and while the dashboard is open.

### PR-5: Access control
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Owners sign in with Google on `/signin`, asking only for `openid` and `email`; the first sign-in creates their household. Pages and APIs need an owner session or a paired tablet's device token (pages go to `/signin`, APIs answer 401). Without either, `/` is the public homepage, linking to sign-in and pairing; a removed tablet goes to `/pair`. Sessions last 30 days.
  - [x] Without `DATABASE_URL`, `AUTH_SECRET` or the Google client settings, every page except the homepage and legal pages answers 503 naming what's missing.
  - [x] The shared-token login is gone (#31): `/login` sends a tablet to the display, and so to pairing.
  - [x] An unpaired tablet opening `/pair` (from the homepage's **Pair a display**, or the installed app, which starts there) shows a pairing code and QR code on `/pair`. The code lasts 10 minutes, is replaced automatically, and works once.
  - [x] The owner approves a tablet at `/pair/approve` (typing the code, or scanning the QR code, signing in first if needed) and names it. A wrong, expired or used code shows "That code didn't match". The waiting tablet learns it was approved within a few seconds.
  - [x] The owner's **Devices** page lists each tablet's name, when it was paired and when it was last seen, with **Rename** and **Remove**. A removed tablet's device is revoked, so it's refused from its next request.
  - [x] A paired tablet gets in with its own device token. The token opens the display and its APIs for that tablet's household only, never the owner's pages. It's replaced after 30 days (the old one works for 24 more hours), and a removed tablet returns to the pairing screen.
  - [x] Pairing (new codes, status checks, approval) is rate-limited per IP address and per code, and sign-in per IP address. Over a limit the server answers 429 with a retry time; the tablet waits it out, and the approval and sign-in pages say how long to wait. Normal use stays well under the limits.

### PR-6: Hosting and deployment
- **Priority:** Must
- **Acceptance criteria:**
  - [x] Runs on Vercel. Every merge to `main` on GitHub deploys to production automatically.
  - [x] Each pull request gets a preview build, which only signed-in Vercel team members can open. Secrets are set for Production only.
  - [x] Server configuration is environment variables (see the configuration table in `docs/system-architecture.md`); changing one takes effect on the next deploy. Display settings are per household, on the settings page.
  - [x] Server errors are logged as structured lines in Vercel's logs, and page views are counted by Vercel Web Analytics without cookies, never with query strings (#30).
  - [ ] Google approves the app's OAuth permissions, and a beta of about 5 households runs for 2 weeks with no open blocking bugs (#30).

## Quality requirements

- **Always on:** keeps the screen awake where the Screen Wake Lock API is available. A public guide at `/tablet-setup` (#69), linked from the homepage, the pairing screen, the "Tablet paired" message and the Devices page, explains the iPad and Android settings that keep a tablet on.
- **Home screen:** added to a home screen, the app opens full screen with the Simply Display icon: an apple-touch-icon for iOS, and 192 and 512 px PNGs plus a maskable icon in the manifest (#69).
- **Resilience:** keeps showing the last good data when a refresh fails, with a "may be out of date" note; while the calendar loads another range, the previous one stays visible, dimmed.
- **Accessibility:** icon-only buttons have names for screen readers and hover tooltips; every chart has a keyboard readout and a table view; color is never the only way to tell things apart (chart legends and labels, calendar names in the legend, initials in member badges); chart and badge colors pass color-blind separation checks against the panel background, and badge letters have at least 5.3:1 contrast.
- **Touch:** icon buttons are 40–44 px; text buttons ("Today", "My location") are about 35 px; swipes don't also open the event they start on.
- **Privacy:** location sent to third-party services is rounded to about 1 km; event notes are shown as plain text only; member tags are read on the server and tag-only lines are not sent to the tablet.
- **Security:** strict browser security headers (content policy limited to the services the app uses, no framing), a gate that is private by default, and a development server reachable only from the developer's computer. Owner sessions are encrypted cookies, only Google accounts with a verified email can sign in, and the household a request belongs to is set by the server, never by the browser.

## Constraints and assumptions

### Constraints

- Google no longer lets third-party apps read Google Photos albums through the Library API (since March 2025). Owners pick photos in Google's Photos Picker instead, and the app keeps its own copies; later changes in Google Photos need another pick.
- Until Google approves the app's OAuth permissions, only accounts on the consent screen's test-user list can sign in, and their Google access expires after 7 days (#30).
- Location and the screen wake lock only work over HTTPS (or on `localhost`).
- On an iPad, a web app added to the home screen keeps its own cookies, separate from Safari's, so a tablet paired in Safari opens unpaired from its icon. Owners add the site to the home screen first and pair from the icon; the guide, the pairing screen and the "Tablet paired" message say so (#69).
- Vercel's Hobby plan connects only to personal or public GitHub repositories (the repository is public for this reason) and doesn't allow commercial use.

### Assumptions to validate

- The layout and touch targets work on the owner's tablet.

## Known limitations

- The default notifications of all-day events don't show as reminders: the Google Calendar API doesn't provide them.
- Calendars from outside Google (Apple iCloud, Outlook) can't be shown, unless they're subscribed to in Google Calendar and Google shows them in the owner's calendar list.
- Redeploying an older deployment in Vercel rebuilds that deployment's code, not the latest `main`.

## Open questions

- [x] Offering Simply Display as a product to other households: Google sign-in, tablet pairing and per-household data in place of the shared token. Built in #17–#31; design: [`docs/features/household-accounts.md`](features/household-accounts.md).
- [ ] Which additional cards to add. Candidates discussed, none approved: weather alerts, trash and recycling day, countdowns, sun and moon, air quality, headlines.

## Out of scope

- Writing to Google Photos or Google Calendar, and changing Google Tasks beyond marking a task done or not done.
- Push notifications or sound.
