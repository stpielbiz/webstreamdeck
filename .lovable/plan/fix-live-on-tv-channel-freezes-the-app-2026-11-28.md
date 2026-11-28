# Fix: Live on TV channel freezes the app

## What the user will see
- Picking a channel from a "Live on TV" game or show card plays it the same way as from Live TV, without freezing.
- Back from that channel returns to Live TV with that channel focused, as today.

## Likely cause (from reading the code, to confirm first)
- Home sends the channel to Live TV, which opens on the "All channels" list and then builds every row down to that channel (often 1,000+ rows) before playing. That build is heavy enough to stall a Fire Stick. From Live TV itself you open a small category, so it never happens.
- The channel picker window on Home is still open when Live TV opens, which can leave the remote's focus trapped.

## Steps
1. Confirm: open a deep channel from the Live on TV picker in the browser and time how many rows Live TV builds; check the same for a favourite channel (same path).
2. Live TV: when opened with a channel, start playback straight away and select that channel's own category, instead of growing the All list down to it.
3. Home: close the picker before opening Live TV.
4. Check in a browser run: Home → game card → channel → playing; Back → Live TV with the channel focused.

## Technical details
- `src/routes/_authenticated/tv.live.tsx` channel-param effect: drop `setLimit(index + PAGE_SIZE)`; call `playChannel` first, set the active category to `initial.categoryId` (when present) and restore focus after the category list renders.
- `src/components/live-now-shelf.tsx`: `setPicking(null)` before `navigate`, and navigate on the next frame.
