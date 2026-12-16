# No more blank screen when coming back to the app

## What happened tonight (from your device log)

- The Fire TV had been asleep for about 20 hours (1,211 minutes) and woke at 19:01:55 your time.
- For the next 32 seconds the app's screen logged nothing at all, then the whole screen started loading again from scratch at 19:02:27.
- After that restart it took about another 14 seconds before Home's information finished arriving.
- During both stretches the screen has nothing to draw, so you see a blank dark screen. Nothing tells you the app is working.

A new version of the site was published while the device slept. That is the most likely reason the screen restarted, but the log does not record why a restart happens, so this is not yet confirmed. Step 1 below makes the app record the reason.

## What will change

1. **Record why the screen restarts.** Every restart writes its reason to the log (new version, screen stopped answering, memory, manual update), plus how long each start-up step takes. If it still happens, the next log names the cause.

2. **A "Preparing your content" screen instead of a blank one.** A Jolzplay screen with a small animated SVG (the green mark with a moving ring) and one line of text appears the instant the app has nothing else to show:
   - when the app starts or restarts: "Preparing your content…"
   - when you come back after a long time: "Updating your content…"
   - when a new version is being picked up: "Updating to the latest version…"
   It disappears as soon as Home is on screen. The remote stays responsive; nothing on it is selectable.

3. **Show Home sooner after a restart.** Home appears from what is already saved on the device, and the latest information (expiry, favourites, Live on TV, Continue watching) fills in afterwards, rather than waiting for all of it first.

4. **Avoid the restart where possible.** Home's screen files are kept ready while the app runs, so going back to Home after a long sleep does not need to download anything, even if a new version was published in the meantime. If a restart is truly needed, the loading screen from point 2 covers it.

5. **The Fire TV app shows the same loading screen itself** in the moments when the page cannot (before it loads, and when Android has cleared it from memory). This part needs a new Fire TV app release (1.0.49) installed through "Check for updates". Points 1 to 4 work after publishing, without updating the app.

## Technical details

- `src/components/app-loading.tsx`: shared full-screen loader (inline SVG, CSS-only animation, brand colours `#121826` / `#79DA8D`), with a `message` prop.
- `src/routes/__root.tsx`: the same markup inlined in the HTML shell with inline styles so it paints before any script loads; removed when the first route mounts. Replace the small "Refreshing…" pill from `useWakeRefresh` with the loader only while Home is not yet visible; keep the pill for the in-place refresh once Home is showing.
- `src/routes/_authenticated/route.tsx`: add `pendingComponent` (loader) with `pendingMs: 0`, since the route is `ssr: false` and `beforeLoad` awaits the session restore.
- `src/lib/wake-refresh.ts`: preload the `/tv` and `/dashboard` route chunks once after first idle (`router.preloadRoute`), so a wake navigation never fetches a chunk whose hash no longer exists after a publish.
- Reload reasons: `debugLog` in a `pagehide`/`beforeunload` listener, a `vite:preloadError` listener that logs and shows the "latest version" loader before the router's automatic reload, and a log line in `hardReload`.
- Home first paint: check which Home queries (`account-access`, `user-settings`, `playlists`, `favorites`, `progress`, `recent-channels`) already restore from `device-cache.ts`; persist the ones that do not, with small payloads only, so Home renders before the network answers.
- Native (`native-app/.../MainActivity.kt`): a branded loading view layered over the WebView at `onCreate`, `rebuildWebView`, watchdog reload, `reloadApp` and long wake; hidden by a new bridge call `StreamDeckNative.pageReady()` sent when the first screen mounts, with a 20-second safety timeout. Log the reason in `reloadApp`. Bump version to 1.0.49; rule added to `native-app/AGENTS.md`.
- Tests: unit tests for the loader message selection and the reload-reason logger; Playwright check that the loader is visible before the first screen and gone after it.

## Not included

- Changing how often data refreshes; the 12-hour reuse and screen-by-screen loading stay as they are.
