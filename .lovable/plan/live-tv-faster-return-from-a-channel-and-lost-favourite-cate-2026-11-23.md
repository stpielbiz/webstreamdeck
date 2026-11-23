# Live TV: faster return from a channel, and lost favourite categories

## 1. Favourite categories (stpierrel@gmail.com)
What I found: nothing was deleted. Favourite categories are saved per playlist.
- Shark1 still has 4: USA SPORTS, USA NFL, USA NHL, USA MLB (saved Oct 16).
- Shark 2 has only USA NHL (saved Nov 19).
The device is now on Shark 2, so the Shark1 picks don't show.

Fix:
- Copy the 3 missing categories to Shark 2 for this account, so all 4 show again.
- From now on, favourite categories follow the account across playlists: a category favourited on one playlist also shows on another playlist that has a category with the same name. Removing it removes it everywhere. This matches how "Sync my playlists" already shares movies and shows.

## 2. Slow, "reset" screen after Back from a channel
What's known: no logs have been recorded in the last 7 days, so the cause isn't confirmed yet. Code paths that could explain a full reset and a slow return:
- the safety watchdog reloading the page after playback stops
- Live TV rebuilding its channel list and guide when full screen closes (re-reading saved data, re-matching sports games)
- the recent-channels list resolving links again on every stop

Steps:
1. Record each stage of the stop (Back pressed, player closed, list visible, focus restored) with timings and a note whenever the page reloads, and why.
2. Ask you to turn on logs, play a channel and press Back 2–3 times. Then read the timings.
3. Fix what the timings show. The likely fix is to keep the channel list and guide mounted, unchanged behind the player, so Back only hides the player and puts focus on the channel. Also make sure the watchdog never reloads right after a normal stop.

## Technical details
- Data fix: insert the `live_category` favourites (item_id 950, 1048, 1050) for playlist `1a2bf2ec…` with the same titles.
- Shared category favourites: in `tv.live.tsx` and `live.tsx`, `favouriteCategoryIds` matches rows of any of the user's playlists by normalised category title against the current playlist's categories. The toggle removes all matching rows.
- Timing traces use the existing `trace`/`debugLog` helpers in `exitFullscreen`, the fullscreen effect and the watchdog.
