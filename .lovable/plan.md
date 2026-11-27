# Live on TV shelf on the TV Home screen

## What the user sees
- A horizontal "Live on TV" row sits above Continue Watching on TV Home.
- It mixes up to 8 cards: sports games in progress or starting within 45 minutes (score, period/clock, team logos), and popular shows airing now on major networks.
- Sports cards get the "(beta)" label, as channel picks are best guesses.
- OK on a card opens a small channel picker with matching channels from the user's playlist; a single match plays straight away. No match shows "Not found in your playlist".
- If nothing is live, the row is hidden. While it loads the first time, nothing shifts: the row only appears once ready.
- Remote: Down from the search bar lands on Live on TV, then Down goes to Continue Watching.

## Keeping Home fast
- One server function builds the whole row and caches it for 3 minutes, so every device gets one tiny reply.
- The device saves the last row and shows it instantly, refreshing quietly every 3 minutes.
- Channel matching only runs when a card is opened, never when Home loads.
- Hidden for expired accounts and accounts with no playlist.

## Technical details
- New `getLiveNow` server function beside `getLeagueSchedule` in `src/lib/game-broadcasts.functions.ts`, reusing the existing ESPN league fetches (NHL, NFL, NBA, MLB, soccer, rugby); in-memory 3-minute cache.
- TV shows: TMDB "on the air"/trending needs an API key secret; fallback is a curated list of primetime network airings from the provider guide of channels the user favourited/recently watched. Decide during build whether a TMDB key is available.
- Ranking: live sports first (leagues the user picked in Sports package first), then upcoming games, then shows.
- New `src/components/live-now-shelf.tsx` mounted in `src/routes/_authenticated/tv.index.tsx` above Continue Watching; uses the shared focus zone and reuses the existing sports channel matcher on open.
- Small test for the ranking/filter rule (live, starting within 45 min, max 8).
