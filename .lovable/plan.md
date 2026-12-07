# Stop re-downloading what is already saved

## What the user sees
- Opening Movies or Shows a second time shows the saved categories and titles at once, with no loading wait.
- Sports package leagues show the games already downloaded today straight away; menus no longer flash or rebuild for nothing.
- Fresh data still arrives, but quietly and only when it is actually due, and the screen only changes when something really changed (a new score, a new title).

## Causes found in the code
1. Movies/Shows catalogue is treated as "old" after 30 minutes and dropped from memory after 60, so returning re-asks the provider and waits for it.
2. Movie/show details (artwork, genres) are force-refetched every time the screen opens, even when everything is saved.
3. Sports schedules refetch every 5 minutes for every league, including leagues with no live game, which redraws the menus.
4. The "coming back" refresh added just before refetches every open screen at once.

## Steps
1. Movies/Shows: keep the saved catalogue as current for 12 hours (same as other saved details) and keep it in memory; the background library sync stays the only thing that refreshes it.
2. Details: remove the forced refetch on open; only look up titles that have no details yet, and only when the title list really changed.
3. Sports: once today's games are downloaded, reuse them. Only refresh while a game is live or starting within 45 minutes (every 2 minutes), otherwise every 30 minutes; a new day downloads fresh. Keep the screen unchanged when the refreshed data is identical.
4. Coming back: refresh only Home's own small data, not the catalogues or sports.

## Checks
- Small test for the sports refresh rule: live game → 2 min, nothing live → 30 min.
- Browser run: open Movies, go to Home, open Movies again, and confirm no new catalogue request and categories show at once.

## Technical details
- `src/components/catalog-workspace.tsx`: system-catalogue and cached-title-metadata use `staleTime/gcTime: SAVED_DETAILS_TTL`; drop the `useEffect` calling `refetchMetadata()`, key metadata on a names hash so it runs only on change.
- `src/components/sports-schedule.tsx` `useLeagueSchedule`: `staleTime` 30 min, `refetchInterval` from a new `scheduleRefreshMs(games, now)` in `src/lib/live-now.ts`; `structuralSharing` stays on so identical data does not re-render.
- `src/lib/wake-refresh.ts`: invalidate only Home keys (expiry/settings, recents, live-now) instead of all active queries.
