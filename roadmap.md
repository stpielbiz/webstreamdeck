# Roadmap

- [done] Show the latest movie/episode stop position on Home immediately: progress updates the shared list before the network save, so returning from playback does not flash the old percentage. 145 web tests pass; real Fire TV playback remains device-only.

- [done] Prevent fast channel changes from losing the next press; recover unconfirmed launches across TV playback and Multi-view, and protect newer player ownership. 141 web tests and 3 Kotlin ownership tests pass; browser simulation passes 15 switches plus rejected-launch recovery. Real Fire TV playback and the full APK build remain unverified; native changes need the next TV app release.

- [done] Keep recent channels newest-first in Multi-view, Recent, and the playback Down bar; preserve order through rapid switches and searches. Three isolated browser checks and the regression suite pass; physical Fire TV verification remains device-only.

- [done] Make TV loading screen-specific: Live TV loads only channels/guide, Movies and Shows load only themselves, Home and playback reuse saved data; background work waits for a 10-second remote pause, details fill in once a minute, and Home keeps its state during menu previews. Build and loading-rule regressions pass; physical Fire TV verification remains device-only.

- [done] Renew sign-in before long-playback movie/episode saves; eight regression checks passed, existing saved positions unchanged. Fire TV playback verification remains device-only.

- [done] Set up notify.jolzplay.com app emails and the Contact us support/feedback form; preview and five rule tests pass, desktop/mobile checked.
- [blocked] Verify live contact email delivery after notify.jolzplay.com finishes DNS verification; current sends correctly report domain_not_verified.

- [done] Rename visible branding to Jolzplay and match the supplied green/dark palette; preserve payment recipient, installed-app identity and saved data. Browser Home/TV branding verified; native launcher and player branding require the next APK update.

- [done] Recent-channel buttons are equal square tiles with the name wrapped on two lines and a grow + glowing-edge focus animation (Fire TV player bar + web player strip)
- [done] Favourites read A–Z everywhere: Live TV Favourites category (TV guide + web channel list) and the Channels/Movies/Shows favourites lists
- [done] Live TV opens with focus on Favourites (TV guide and web category list) when the account has favourite channels; otherwise focus still starts on All channels
- [done] Favourites above Recent in Live TV, with favourite-channel guide listings on TV and web; real-channel verification unavailable because the test account has no playlist

- [done] Press-and-hold confirm dialog before removing favourites / continue-watching items
- [done] Keep the TV awake while the movie/show details update runs in Settings
- [done] TiviMate-style recent-channels bottom bar in full-screen player (native Down key + web strip); native needs new APK
- [done] Recents bar shows only for live channels — movies/shows keep Down for seek controls; stale list cleared on non-live play (native needs new APK)
- [done] Settings on/off cards: whole card is the switch, highlighted when on, On/Off word shown
- [done] Holding a channel to favourite it no longer starts the stream: the quick-press click is swallowed for as long as OK is held and briefly after release (verified in a real browser: hold = favourite only, quick press = play)

- [done] Brand renamed to Streamivo everywhere it is shown (site titles, page copy, wordmarks, TV shell, download page, app name and update dialogs); internal names kept so existing installs and saved data keep working
- [done] TV home opens with the remote on the Home menu entry (highlighted, still not selectable); Right goes into the home content at the first tile instead of the search box
- [done] "Preparing your content" loading screen instead of a blank screen (start, wake, version swap), restart reasons logged, Home shown from saved lists first; Fire TV app part needs the next app release

- [done] Keep guide data on return: 12-hour retention, local restoration, short-listing reuse, web guide consistency and regression checks; real-guide browser/Fire TV verification unavailable (available account expired with no playlist)
- [done] Live TV draws only on-screen channel rows and moves without redrawing the list; guide re-downloaded only when saved listings run short; actor search lists all matches

- [done] Remove paid AI from all movie/show details paths; preserve saved details and persist negative matches. Four new regression tests and the existing suite pass; app checks clear. Published rollout awaits publishing.

- [done] Return directly to the playback origin without a leftover Fire TV web player; 121 unit tests and seven isolated browser checks pass (Home movie/show/live, exact resume, Next, guide focus, title details, browser return). Independent review clean; physical Fire TV playback still requires device verification.
- [done] Clear “Starting playback…” as soon as the selected stream launches; recent-channel preparation no longer holds the notice or blocks another launch. Isolated Fire TV checks pass with a stalled background lookup.
- [done] Redesign Fire TV Home search result navigation: Down from Clear enters the first result, rows/columns move one step without skipping, Up returns to search, and Show all stays reachable. Five isolated browser checks pass.

- [done] Tighten Fire TV Multi-view: stagger starts and retries, allow only one pending reconnect per screen, reset backoff after steady playback, and use smaller four-screen buffers. Four recovery tests pass; web build is clean. Full APK and physical Fire TV verification remain device-only.
- [done] Single-stream restarts: the playback Down bar no longer lists the channel on screen (OK on it restarted the stream), and Multi-view frees its provider connections the moment it closes. Unit tests pass; the Multi-view part needs the next Fire TV app build and a device test.
- [done] Closing a channel on Fire TV now drops its provider connection immediately instead of when Android destroys the player. Needs the next Fire TV app build and a device test.
- [done] Fire TV "No connection" screen: buttons keep the remote, Try again really checks, Restart app added, and the screen only appears when Jolzplay is truly unreachable. Decision tests pass; needs the next Fire TV app build and a check on a real device.

- [in progress] Yearly card subscription through the owner's Stripe account (checkout, automatic activation, billing page, daily 7-day renewal email, 48h live-only grace) and 3-panel Admin with Payments & Billing settings. Built; 135 tests and browser checks of the payment page and Admin pass; review findings fixed. No real card payment has been made yet. Waiting on the owner: Stripe secret key and webhook secret, the price ID entered in Admin, and publishing (the reminder schedule and webhook address only work on the published app).
- [done] Fire TV Playlists screen: list buttons (Use, Test, Edit, Delete, Add a source) now show the shared selection highlight and recover a lost selection. Home screen image declared on the launcher entry too; needs the next Fire TV app build and a device check.
