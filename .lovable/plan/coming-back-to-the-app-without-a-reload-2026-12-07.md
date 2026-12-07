# Coming back to the app without a reload

## What the user sees
- After a long time away (overnight, hours), the Fire TV app shows the last screen at once, with no blank screen and no reload.
- If the user was deep inside a section, the app brings them back to Home with a short "Refreshing…" note at the top, instead of the screen going blank.
- Home updates first: account status, Continue Watching, Live on TV and favourites counts, using saved data while fresh data arrives quietly.
- Channels, movies, shows and the guide refresh afterwards in the background, without blocking the remote.
- A newly published site version is no longer applied by reloading when the app wakes. A small "New version ready" note appears on Home, and the update is applied the next time the app is opened from scratch, or when the user presses "Check for updates".

## Why it reloads today (confirmed in the code)
1. The Fire TV app clears its web cache and reloads the whole page when it resumes after more than 30 minutes away.
2. The website's update check runs whenever the screen becomes visible again, and reloads straight away if a new version was published and the user is on Home.
Both cause the "shows, goes blank, reloads" sequence and the 5–10 second wait.

## Steps
1. Fire TV app: remove the clear-cache-and-reload on resume. Instead, tell the page it woke after a long absence.
2. Website: on that wake signal (or a visible-again after 30+ minutes in the browser), go to Home if needed, show "Refreshing…", then refresh Home's own data first and queue the library and guide refresh behind the existing background gate.
3. Update check: on wake, only mark a new version as waiting and show "New version ready" on Home; never reload on wake. Fresh app starts still load the newest site.
4. Add a log line for each wake stage (woke, Home shown, Home data ready, background done) with timings, to confirm the gain on a Fire Stick.

## Checks
- Small test for the wake rule: a wake after 30+ minutes returns to Home and never reloads; a short absence changes nothing.
- Browser run simulating a long absence: no page reload, Home stays visible, "Refreshing…" appears and clears.

## Technical details
- `native-app/.../MainActivity.kt` onResume (line ~381): replace `clearCache` + `reload()` with `evaluateJavascript("window.__streamDeckWokeAfter && window.__streamDeckWokeAfter(<ms>)")`. Needs a new Fire TV app release; until then step 3 alone stops the website-side reload.
- `src/lib/web-update.ts`: visibility/focus checks only set `pending`; expose it via a small store so Home shows the note; reload only from the explicit button or the existing cold start.
- New `src/lib/wake-refresh.ts`: handles the wake signal, navigates to `/tv` (or `/dashboard`), invalidates Home queries first, then calls `requestLibraryRefresh` through `background-gate.ts`.
- Watchdog reloads for a truly frozen page stay as they are.
