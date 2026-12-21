# Smoother channel navigation, a guide that is downloaded once, and complete actor search

## What I found

**Channel and favourites navigation (Live TV)**
- Every Up/Down press on a channel records the newly selected channel on the whole Live TV screen. That makes the screen redraw every channel row it has loaded, including each row's programmes and time grid, on every single key press.
- The list grows by 40 rows each time you scroll near the end and never shrinks, so the further down you go, the heavier each key press becomes.
- Each key press also restarts a "does the guide need updating?" check for the loaded rows.

**Guide being downloaded again**
- A channel's listings are requested again once they are 4 hours old, no matter how far ahead the saved listings already reach. Listings that already cover tonight and tomorrow are still re-downloaded.
- Channels whose provider has no listings are asked again every 30 minutes.

**Actor search**
- "Speed" (1994) is saved in the shared details with Sandra Bullock, so the information is there.
- Search shows at most 30 results per section, in playlist order. The shared details hold 40 movies with Sandra Bullock and 98 with "Dwayne", so the rest are cut off. This is the confirmed reason results are missing.
- An actor match is only recognised when the playlist's title and year line up exactly with the saved details. I could not read your playlist's exact name for Speed from here, so this second cause is unconfirmed and is checked in step 3.

## What will change

### 1. Light channel navigation
- Moving between channels will only redraw the row you leave and the row you land on, not the whole list.
- Only the rows on screen (plus a few above and below) are drawn, however long the category is, so the 500th channel moves as quickly as the first.
- The guide check waits until the remote has paused instead of restarting on each key press.
- Applies to every Live TV list: Favourites, Recent, categories and channel search.

### 2. Guide downloaded once
- A channel's guide is not requested again while its saved listings still cover the next 6 hours. With listings saved through tomorrow, opening Live TV tomorrow uses what is already on the device.
- Only the missing part is fetched when coverage runs short, and it is added to the saved listings.
- Channels with no listings from the provider are retried every 6 hours instead of every 30 minutes.

### 3. Complete actor search
- When the search matches an actor, all matching movies and shows are listed (up to 100 per section), with titles featuring that actor shown first. The first 30 are drawn, with a "Show all" button for the rest, to keep the screen light.
- Titles are matched to saved actors by name with or without the year, so a playlist entry such as "Speed" or "Speed (1994)" both match.
- Check with the real playlist that Speed appears for "Sandra Bullock" and that "Dwayne" returns the full list.

## Technical details
- `src/routes/_authenticated/tv.live.tsx`: move the channel row into a memoised `GuideRow` component with stable callbacks; keep the focused channel in a ref (plus a `data-focused` attribute for the highlight) instead of screen state; window the rows by `ROW_HEIGHT` with top/bottom spacers replacing the growing `limit`; remote Up/Down scrolls the target row into the window before focusing it; debounce the guide effect on a paused-focus value rather than `focusedId`.
- `src/lib/guide-cache.ts`: `needsGuide` decides by coverage (latest saved programme end versus now + 6 h) instead of age; `GUIDE_RETRY_MS` 30 min to 6 h; `mergeGuideEntries` merges new programmes into existing ones by start time. Update `guide-cache.test.js` with: covered-through-tomorrow is not requested the next day; short coverage is requested; empty channel waits 6 hours.
- `src/components/global-search.tsx`: sort actor matches first, cap 100, render 30 with "Show all"; match `castHits` on both `key` and the year-less slug. `searchTitlesByCast` in `src/lib/metadata.functions.ts` stays as is (limit 500).
- Small test for the actor matching rule beside the existing `src/lib` tests.
- No database changes and no Fire TV app update.

## Not included
- Home favourites cards and Movies/Shows grids are left as they are; if they still feel jerky after this, logs from that screen will show where.
