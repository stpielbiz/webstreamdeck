# Return straight to where playback started on Fire TV

## What is happening today

- Every Fire TV stream (Live TV, movies and shows) opens an extra web player layer in the background behind the full-screen Fire TV player — either a full-screen player popup ("Playing in the Jolzplay player" / "Play again") or a separate watch page.
- When you press Back to stop a stream, the Fire TV player closes immediately and reveals that background player screen while the app catches up (the latest device logs show 0.3 to 1.4 seconds of delay, and low-memory pauses during long streams can leave that screen stuck).
- Starting a movie from Home's Continue watching opens `/tv/watch/movie/...`, which did not wire a stop callback, and starting a Live TV channel from Home (Favourite channels, Live on TV, or Home search) opens `/tv/live` without recording that you came from Home — so stopping the channel leaves you inside Live TV instead of returning to Home.

## What will change

1. **Start Fire TV streams directly without opening the web player screen**
   - On the Fire TV app, starting a channel, movie or episode launches the full-screen Fire TV player directly from the screen you are already on, without mounting the web player popup or navigating to a separate watch page.
   - While the stream link is being prepared, you stay on your current screen with a brief starting notice.
   - When you press Back to stop the stream, the full-screen player closes and your previous screen is already underneath — ready to use straight away, with no web player flash and no leftover player overlay to hang on.

2. **Always return to where you started the stream**
   - **Live TV from Home** (Favourite channels, Live on TV, Home search and game suggestions): plays directly from Home on Fire TV and returns to Home when stopped. On regular browsers (or direct links), `/tv/live` also remembers where you came from (`home` or `favorites`) and returns there on stop.
   - **Live TV from the Live TV guide**: plays without opening the web player dialog, returning straight to your channel or sports card in the guide.
   - **Movies and shows from Home's Continue watching**: plays directly from Home on Fire TV (keeping exact resume position, progress saving, and automatic Next episode) and returns straight to Home's Continue watching card when stopped.
   - **Movies and shows from Details, Favourites, Search and Franchises**: plays directly on Fire TV without showing the web player box or player popup, returning straight to the title details or franchise item where you clicked Play.

3. **Keep progress, recents and fallback paths safe**
   - Live TV streams started from Home still populate the Fire TV player's Down-arrow recent-channels bar and update your Recent channels when you switch channels inside the player.
   - Movies and shows still save your stop position (using the existing session-renewal guard) and advance to the next episode when an episode ends or Next is pressed.
   - Regular web browsers keep the existing inline/full-screen web player unchanged, and the standalone watch routes (`/tv/watch/movie/$id`, `/tv/watch/series/$id`) are fixed to pass a stop handler and never flash the web player on Fire TV if opened directly.
   - Everything lives in the web app, so publishing applies the fix with no Fire TV app reinstall needed.

## Technical details

- Add a shared headless native-playback controller (`src/lib/native-playback.ts`) that:
  - Resolves playback URLs (and, for live channels, updates Recent and pushes recent-channel URLs via `sendRecentChannels`, listening to `__streamDeckChannelSwitched`).
  - Calls `playNative(...)`, pauses background sync via `markPlayerOpen(true)`, wires `__streamDeckProgress`, `__streamDeckEnded`, `__streamDeckClosed` and `__streamDeckResumed` (checking `isPlayerOpen()` without blocking short sessions), saves final VOD position on close, and restores focus to the triggering element.
  - Handles episode auto-advance on `__streamDeckEnded` for series launched directly from Home, Title Details, or Franchises.
- Update TV entry points to use the direct native launcher when `hasNativePlayer()` is true (falling back to the existing web player UI in browsers):
  - `src/routes/_authenticated/tv.live.tsx` (add `from?: "home" | "favorites"` search param for browser return; skip mounting the full-screen `VideoPlayer` dialog on Fire TV).
  - `src/routes/_authenticated/tv.index.tsx` (Continue watching movies and shows launch directly on Fire TV).
  - `src/components/favourites-lists.tsx`, `src/components/live-now-shelf.tsx`, `src/components/global-search.tsx` (live channels launch directly on Fire TV, and pass `from: "home" | "favorites"` when navigating to `/tv/live` in browsers).
  - `src/components/title-details-dialog.tsx`, `src/components/franchise-collection.tsx`, `src/routes/_authenticated/tv.show.$id.tsx` (launch directly on Fire TV without mounting `<VideoPlayer>`).
  - `src/routes/_authenticated/tv.watch.movie.$id.tsx` & `src/components/video-player.tsx` (wire `onStop` on the movie watch route, keep `nativeActive` hidden/silent during close so `<video>` controls never flash, and tighten `checkReturn` when `isPlayerOpen()` reports closed).
- Add unit tests in `src/lib/native-playback.test.js` covering return destinations, progress saving on close, and idempotent close/resume cleanup.