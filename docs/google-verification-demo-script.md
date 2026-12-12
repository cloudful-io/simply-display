# Google OAuth verification: demo video script

The video Google's reviewers watch to approve Simply Display's permissions (#30). It must show the real sign-in, the consent screen with the OAuth client ID, and each permission being used.

**Target:** about 5 minutes, in English, uploaded to YouTube as **Unlisted**. Captions are burned in (added in iMovie or a similar editor) or read aloud as a voice-over; both work.

## Before you record

- **Use a demo Google account**, not your family's. Give it 2–3 calendars with a few events this week (for example "Soccer practice", "Lunch with Grandma", "Piano lesson") 5–10 photos in Google Photos, and a Google Tasks list named "Groceries" with 4–5 items (for example "Milk", "Bread", "Apples"), with "Bread" due today (the scene ticks off "Milk", so the slideshow still has one item due). The video then shows no private family data.
- **Remove Simply Display's access** from that account first (myaccount.google.com → Security → Third-party connections), so the consent screen appears in full.
- **Two browser windows side by side:** the left one is the owner (phone or computer), the right one plays the tablet. Use a private window for the tablet so it has no session.
- **Recording:** on a Mac, press Cmd+Shift+5 → Record Selected Portion. Use 1920×1080 if you can, with browser zoom at 110–125% so text is readable.
- **Hide everything else:** bookmarks bar, other tabs, notifications (Focus mode).

## Script

Each scene lists what to do and the caption to show. Times are rough.

### 1. Introduction (0:00–0:20)

**Do:** open `https://display.cloudful.io/` and scroll slowly through the homepage, then point to **Privacy policy** in the footer.

**Caption:**
> Simply Display turns a tablet into an always-on family display: photos, calendars, lists and weather.
>
> This video shows how it uses Google sign-in, Google Calendar, Google Photos and Google Tasks.

### 2. Sign in with Google (0:20–1:00)

**Do:** click **Get started**, then **Sign in with Google**. Choose the demo account. On Google's consent screen, **pause for 3–5 seconds**, and zoom in on:
- the address bar, showing `accounts.google.com/...` with `client_id=` in the URL;
- the app name **Simply Display** and the list of permissions.

Click **Continue**. Simply Display opens **My Household**.

**Caption:**
> The household owner signs in with Google. Sign-in uses only their email address and Google account ID.
>
> Google's consent screen shows the app name and the OAuth client ID in the address bar.

### 3. Calendar list: choosing calendars (1:00–1:40)

**Scope shown:** `calendar.calendarlist.readonly`

**Do:** open **Settings** → **Calendars**. Click **Connect Google Calendar** and approve the calendar permissions on Google's screen (pause on it). Back in Settings, tick 2 calendars from **Your Google calendars** and click **Save calendars**.

**Caption:**
> Permission: see the list of your calendars (read-only).
>
> Used so the owner can choose which calendars the display shows.

### 4. Calendar events: showing the agenda (1:40–2:20)

**Scope shown:** `calendar.events.readonly`

**Do:** click **Open the display** (or the display card on My Household). Tap the screen to show the calendar and weather. Point at events from the two chosen calendars.

**Caption:**
> Permission: view events on your calendars (read-only).
>
> Used to show events from the chosen calendars on the household's display.
>
> Simply Display never creates, changes or deletes anything in Google Calendar.

### 5. Photos you pick: the slideshow (2:20–3:10)

**Scope shown:** `photospicker.mediaitems.readonly`

**Do:** go back to **Settings** → **Photos**. Click **Connect Google Photos** and approve (pause on Google's screen). Click **Add photos**; Google's Photos Picker opens. Pick 4–5 photos and click **Done**. Show the thumbnails in Settings, then open the display and let the slideshow run for a few seconds.

**Caption:**
> Permission: access only the photos you select in the Google Photos Picker.
>
> Used to show those photos as the display's slideshow. The app can't see the rest of your library.

### 6. Google Tasks: lists on the display (3:10–3:55)

**Scope shown:** `tasks`

**Do:** go back to **Settings** → **Lists**. Click **Connect Google Tasks** and approve (pause on Google's screen). Tick **Groceries** and click **Save lists**. Open the display, tap the screen, and switch the right-hand column to **Lists**. Tick off "Milk"; it's crossed out with **Undo**, then leaves the list. Tap outside the cards to return to the photos, and point out the note under the weather chip ("1 due today"). In a separate tab, open Google Tasks (tasks.google.com) and show "Milk" under **Completed**.

**Caption:**
> Permission: create, edit, organize and delete your tasks.
>
> Used to show the task lists the owner chooses, such as a shopping list, and to mark an item completed when someone ticks it off on the display.
>
> That is the only change Simply Display makes: it never creates, edits or deletes tasks.

### 7. Pairing a tablet (3:55–4:30)

**Do:** in the tablet window, open `https://display.cloudful.io/pair`; it shows a code and a QR code. In the owner window, click **Pair a tablet**, type the code, name it "Kitchen tablet", click **Pair tablet**. The tablet window switches to the display.

**Caption:**
> Tablets never sign in to Google. The owner approves each tablet with a short code.
>
> The tablet then shows the household's photos, calendars and lists.

### 8. The owner stays in control (4:30–5:00)

**Do:** open **Devices** and show **Rename** and **Remove** on the tablet (you can remove it). Open **Settings** → **Household** and show **Delete household** and its explanation, but **don't click it** unless you're using the demo account.

**Caption:**
> The owner can remove a tablet at any time.
>
> Deleting the household erases its data and asks Google to revoke Simply Display's access.

### 9. Close (5:00–5:10)

**Do:** return to the homepage and show the footer links.

**Caption:**
> Privacy policy: display.cloudful.io/privacy
>
> Questions: support@cloudful.io

## After recording

1. Trim pauses, add captions, export at 1080p.
2. Upload to YouTube as **Unlisted**. Title: "Simply Display: Google OAuth permissions demo".
3. Paste the link into Google Auth Platform → Data Access → the demo video field, and submit for verification.
4. Send the video id to add it to the homepage (`DEMO_VIDEO_ID` in `src/components/Homepage.tsx`). It appears in a "See it in action" section below the hero, which already has its own short marketing clip (#63, #71).
