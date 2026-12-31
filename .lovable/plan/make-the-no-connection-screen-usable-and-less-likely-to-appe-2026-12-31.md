# Make the "No connection" screen usable and less likely to appear by mistake

## What I found

The screen in the photo is drawn by the Fire TV app itself (not the website). It appears when the page stops answering for about 12 seconds and, at that moment, Fire TV reports that its internet is not confirmed.

Reading the code shows three weaknesses that match what users describe:

1. **The remote can end up pointed at the hidden page instead of the two buttons.** The app hands the remote back to the page whenever it resumes or its window regains focus, and it does this even while the "No connection" screen is up. From then on, arrow and OK presses go to the frozen page behind the message, so neither button reacts. In the photo, neither button is highlighted, which fits this.
2. **"Try again" does nothing visible unless Fire TV itself says the internet is back.** It only shows a short "Still no connection" note. "Network settings" fails silently if the Fire TV does not accept the request. Back is deliberately swallowed, so there is no way out except force-closing the app.
3. **The app trusts a single Fire TV signal to decide it is offline.** That signal can be wrong for a while (after a Wi-Fi hiccup, with some VPNs or filtered home networks) even though streaming would work. That explains why the screen shows up after things were working, and why it then never closes by itself.

I can't confirm from here which of these each affected user hit, since it only happens on the device, so the plan closes all three.

## What will change

### The screen itself
- Three clearly highlighted buttons: **Try again**, **Restart app**, **Network settings**. The selected one gets an unmistakable green highlight.
- The remote stays locked to these buttons for as long as the screen is shown; the app no longer hands it back to the hidden page.
- **Try again** always does something: it shows "Checking…", really tests the connection, and either reloads Jolzplay or says plainly that the internet is still unreachable.
- **Restart app** closes and reopens Jolzplay cleanly. If a recording is running, it rebuilds the page instead so the recording is not lost (same rule the app already uses).
- **Network settings** opens Fire TV's network screen, with a fallback to general settings, and a visible note if neither can be opened.
- **Back** on the remote acts as "Try again" instead of doing nothing.
- The text is reworded to say what to do, and the screen still closes by itself when the connection returns.

### Fewer false alarms
- Before showing the screen, and while it is shown, the app checks the connection for real by briefly contacting Jolzplay, instead of relying only on Fire TV's own indicator. If Jolzplay is reachable, the app reloads the page (or restarts) rather than showing "No connection".
- If the page is frozen but the internet is fine, the existing automatic reload/restart path handles it, as today.
- Each time the screen appears, the app's log records what Fire TV reported and what the real check found, so future reports can be explained.

## Delivery

This lives in the Fire TV app, so users get it with the next app update, not by publishing the site. Anyone stuck on the current screen today has to force-close Jolzplay once (Fire TV Settings, Applications, Manage Installed Applications, Jolzplay, Force stop).

## Technical details

- `native-app/android/.../MainActivity.kt`
  - `showOffline()`: add the Restart button (calls existing `restartApp()`), focus-state background for buttons, `nextFocusLeft/Right` wiring, status line for "Checking…" / failure text.
  - Guard `webView.requestFocus()` in `onResume`, `onWindowFocusChanged` and the "page didn't have focus" branch of `dispatchKeyEvent` with `offlineView == null`; when the offline view is up, re-focus its last focused button instead.
  - `dispatchKeyEvent`: Back (key up) on the offline screen triggers Try again.
  - Watchdog `ping`: replace the direct `NetworkStatus.isOnline` checks with the combined check below; keep auto-close.
- `NetworkStatus.kt`: add `canReachApp(url)` (background-thread HEAD/GET to the `START_URL` origin, ~4 s timeout, any HTTP response counts as reachable), result posted back to the main thread. Keep `isOnline` as the fast signal.
- New pure helper `OfflineDecision.kt` (same pattern as `MultiViewRecovery`): given the system flag and the probe result, returns show-offline / reload / stay. JUnit tests in `app/src/test/.../OfflineDecisionTest.kt` covering: system says offline but probe succeeds leads to reload, both fail leads to the screen, probe success while the screen is up closes it.
- `native-app/AGENTS.md`: one line on the offline screen rule (owns focus while shown; offline decided by a real reachability probe).
- Verification: the helper tests run here with Kotlin/JUnit as before; the full app cannot be built or run in this environment, so button focus and the settings shortcut need a check on a real Fire TV after the next app build.
