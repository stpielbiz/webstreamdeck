# Native app notes

These rules apply to `native-app/` (the Fire TV app). Read `AGENTS.md` at the project root for the site-wide rules.

- Native Fire TV app lives in `native-app/android/` (Kotlin WebView + Media3 player, JS bridge `window.StreamDeckNative`) and is built by `.github/workflows/android.yml` — providers block server/browser playback, so device-side playback is required.
- Native app checks GitHub releases at launch/on request; installs via Android's user-approved installer — secure in-app upgrades.
- Native Back is consumed once on key release and routed to the site's layer-aware handler; player close and completion have separate callbacks — no skipped layers.
- Provider calls use `device-provider.ts` hooks: Fire TV runs `iptv-provider.ts` on-device via `fetchToUrl` (body served at `/__native-body/<id>`; `fetchText` fallback), else server — providers blank our servers; giant script strings froze the page.
- Recordings are device-only: native `RecordingManager` (foreground service + alarms) saves .ts files and its index on the Fire TV; web reads them via bridge — browsers can't record in background.
- Player recents bar: `StreamDeckNative.setRecentChannels` feeds it; Down toggles, OK switches (reports `__streamDeckChannelSwitched`). Live-only: VOD keeps Down for seeking.
- Files Media3 can't decode (format/decoder errors, VOD only) show `VlcFallback`: auto-open VLC after a 3 s countdown or offer to install it; the URL is remembered on-device so replays skip straight to VLC — no reconnect loop on unplayable files.
- The app draws its own "Preparing your content" screen over the WebView at start, rebuild, any reload and a slow wake; the page clears it with `StreamDeckNative.pageReady()` (20 s safety timeout). A page that does not answer within 8 s of a long wake is reloaded, and every reload logs its reason — a blank screen with no explanation is never acceptable.
- A closing player or Multi-view stops its streams at once (`player.stop()` on Back/finish/onStop), not in `onDestroy` — Android destroys seconds later, and the leftover provider connection made the next channel reconnect.
- The native "No connection" screen owns the remote while shown (nothing hands focus to the WebView), offers Try again / Restart app / Network settings, and is decided by `OfflineDecision` from the system signal plus a real request to the site (`NetworkStatus.canReachApp`) — the system signal alone was wrong at times and left users on an unusable screen.

- Play requests reserve ownership on acceptance, never silently drop a request for a cooldown; report failures through `__streamDeckLaunchFailed`. Instance-owned status prevents late destruction clearing newer playback; `immediatePlayback()` advertises compatibility to the shared site controller.
- The Home screen image (`banner`, `ic_launcher`) is declared on both the application and the launcher activity, with a default-density `drawable/banner.png` beside the xhdpi one — Fire TV dropped the picture after an in-place update.
