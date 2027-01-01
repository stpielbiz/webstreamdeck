<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Movies/Shows: persistent 20/80 category/content browsing, zone-bound focus — deterministic remote nav.
- Selecting a Movie or Show opens a compact modal with details and preview playback; remote Back closes it before leaving the section.
- Device pairing uses the public `/device-login` entry screen and returns there after authentication; legacy Firestick and TV-specific links redirect to it. Signed-out Fire TV goes to `/tv/pair` via `signedOutPath()`.
- Root auth listener reloads only on account change — SIGNED_IN re-fires on visibility; reloads froze Fire Stick.
- The TV home uses a persistent menu/details workspace: focus previews a section, OK opens it, and content rows remain independently remote-navigable.
- Remote focus uses a shared inset :focus indicator and action-only targets; rows navigate by order, dialogs isolate focus — reliable selection. A control drawing its own focus look opts out with `data-focus-glow`.
- Continue watching uses horizontal shelves; Home and Favourites share compact three-column channel/movie/show lists with action-only row focus and shared title dialogs.
- Continue Watching episode links carry the selected episode ID and season/episode coordinates; playback resolves them through selectResumeEpisode before starting, so playlist sync cannot send users to the season picker or a different episode.
- Navigation preserves device mode: TV routes and TV-opened shared screens return to `/tv`, while regular browser screens return to `/dashboard` — keeps remote users out of the desktop shell.
- Live TV is the single guide destination and uses a persistent category rail with a horizontally navigable programme timeline — no duplicate Guide.
- Library data is persisted on-device in IndexedDB (device-cache.ts), refreshed by useLibrarySync (the only refresher of the full channel list, shared by Live TV and search); automatic downloads are scoped by `automaticLibraryScope` to the active TV screen, heavy saves/sync/backfill wait for a 10-second remote idle through `background-gate.ts` and yield in slices — unrelated downloads and main-thread stalls froze Fire Stick navigation.
- Loading feedback never hides saved data: catalogues show placeholders only when nothing is cached, and TV section links show an opening overlay until navigation unmounts the menu.
- Title details (genres, artwork, cast) are backfilled slowly by `useTitleBackfill` into the shared `title_metadata` store only for the movie/show catalogue currently open, at most once a minute while idle — every user contributes, each title is resolved once, and browsing never waits on it.
- Cross-playlist resume is opt-in per account (`user_settings.sync_playlists`) and matches titles by normalised name (+ season/episode) through `src/lib/playlist-sync.ts` — provider item IDs differ between playlists. The newest saved row wins over an older one on the active playlist — stale same-playlist rows sent users back 20+ min.
- Catalogues cache raw provider entries and derive grouped titles with selectable stream variants — hides duplicate quality copies, keeps playable IDs.
- Franchise lists are resolved once per title key into the shared franchise_lookups table and matched to catalogues on-device — avoids repeat AI lookups.
- All title details entry points use the shared inline franchise panel and a title history within one dialog — related titles keep variant selection and Back returns to the previous title without stacking dialogs.
- Saved franchise collections are account-owned and the Franchise navigation is conditional on at least one saved collection — empty accounts are not given a dead-end menu.
- All search inputs use the shared SearchField with local draft state and confirmation on Enter, blur or keyboard dismissal; native Back is consumed before page navigation — no per-letter requests.
- Fire TV display density is an account setting applied through the shared TV shell and root sizing selectors, never browser zoom — stable focus geometry.
- Account expiry is stored separately from roles; access has three levels decided only by `accessLevel`/`canOpen` in `src/lib/access-level.ts` (full, live-only grace, expired) — nav, redirects and Admin must not re-derive them.
- Card billing talks to Stripe through the fetch client in `stripe.server.ts` (no SDK — Workers runtime); the webhook only reads a subscription ID, then `syncSubscription` re-reads that subscription from Stripe and applies the pure `subscriptionUpdate` rules — repeat and out-of-order events converge. Every Stripe object carries `metadata.app`, because the Stripe account is shared with another app.
- Recurring work runs as App Workflows under `src/lib/workflows` (renewal reminders daily), never cron jobs or page timers.
- Multi-view: one player per screen; Recents capped at 10/playlist.
- Public homepage copy, actions and feature cards live in src/content/homepage.ts — edit content without touching layout.
- Subdirectory notes: `native-app/AGENTS.md` covers the Fire TV app (JS bridge, packaging, recording, in-app upgrades) — read it before changing files there.
- Visible branding uses the shared BrandMark/BrandName components; internal names keep the original `streamdeck` spelling (bridge `window.StreamDeckNative` / `__streamDeck*`, `applicationId` `app.streamdeck.tv`, `streamdeck.*` storage keys, `stream-deck-tv.apk`, repo and domain, keystore alias) because renaming them breaks installed apps, in-place updates and saved on-device data.
- App emails use the managed server-only template sender, with feature-specific validated triggers and no local email queue; `/lovable/` previews authenticate themselves and bypass app redirects.
- Auth guard trusts the local session and signs out only on a clear server rejection; the Fire TV app keeps a private sign-in backup (`session-keeper.ts`) — network blips were forcing re-pairing.
- TV Home "Live on TV" row: games come from one cached `getLiveNow` server call, shows from the saved guide for favourite/recent channels, and channel matching runs only when a card is opened — keeps Home light on Fire Stick.
- Waking after 30+ min away never reloads the page: the Fire TV app calls `__streamDeckWokeAfter`, `wake-refresh.ts` returns to Home and refetches active queries; new site versions only show "New version ready" — reloads blanked the screen for 5–10 s.
- Saved provider lists (catalogues, categories, channel lists, metadata) use `SAVED_DETAILS_TTL` everywhere they are queried, since a shorter staleTime on any shared key refetches for all; league schedules refresh by `scheduleRefreshMs` (fast only while games are live).
- Movie/episode writes use the shared progress-session guard before saving, renewing aging credentials and retrying a rejected bearer with the same input — native playback can suspend WebView token refresh.
- Nothing-to-draw moments (sign-in restore, device-cache hydration, version swap) render the shared `AppLoading` screen (inline styles + SVG animation, so it paints before CSS/JS); page restarts record their reason through `noteReload` — blank screens were unexplained.
- Home's small account lists (`ACCOUNT_KEYS` in device-cache.ts) are saved on-device, hydrated as stale so they always re-check, and cleared on sign-out — Home paints before the network answers.
- Live TV guide rows are windowed and memoised (`GuideRow`), with the focused channel kept in a ref and published to state only after the remote pauses; channel guides are re-requested by remaining coverage (`needsGuide`), not age — per-key redraws and repeat downloads made Fire Stick navigation jerky.

- Fire TV playback sessions use the shared headless native controller; origin screens remain mounted, and close/ended callbacks release their session before saving or advancing — prevents player layers and duplicate return navigation.
