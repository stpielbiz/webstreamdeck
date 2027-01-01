# Make every channel press open a channel on Fire TV

## What went wrong (confirmed in your TV's own log from tonight)

At 21:51:41 you backed out of a channel and pressed OK on the next one 1.3 seconds later. The log shows:

```text
21:51:41.066  Player closed
21:51:42.345  OK pressed on the next channel
21:51:42.486  Play request ignored (player open=false)
21:51:42.489  Page: "player launched"
21:51:46 … 21:53:41  OK pressed four more times – nothing
```

Two things combined:

1. The Fire TV app silently drops a request to open a channel when it arrives within 1.5 seconds of the last channel closing (or within 3 seconds of the previous request). It was meant to stop players piling up, but it throws away a real press.
2. The page did not know the request was dropped. It believed a channel was playing and ignored every later press. Its safety check, which should notice within 5 seconds that no player is open, has never worked on a real Fire TV because of the way it asks the app that question. So the screen stayed locked until the page was restarted.

It is not about the number of channel changes: it happens whenever the next channel is chosen quickly after closing the last one, which becomes likely after several changes.

## What I will change

### Part 1 – on the site (arrives as soon as you publish, no app update needed)

- Fix the safety check so the page really can ask the app whether a player is open. A stuck "playing" state then clears itself instead of lasting forever.
- Never send a request the app would drop. If OK is pressed too soon after a channel closed, the page keeps "Starting playback…" on screen and opens the channel the moment the app will accept it (at most about 1.5 seconds), instead of losing the press.
- After asking the app to open a channel, confirm within about 3 seconds that the player really appeared. If not, release the lock and try once more; if that also fails, show "Couldn't start this channel. Press OK to try again." Nothing is ever ignored without a message.
- When OK is pressed while the page thinks something is playing but the app says no player is open, clear that state on the spot and start the channel.
- Apply the same rules to the other places that open the TV player: Movies and Shows, Continue watching, and Multi-view (which has the same silent drop today).

### Part 2 – in the Fire TV app (arrives with the next app update)

- Remove the two time windows that drop presses. Stacked players are prevented by marking the player as open the instant a request is accepted, rather than by a timer.
- If the app ever does refuse a request, it tells the page straight away, so the page never waits on something that will not happen.
- Fix a related slip: a player that closed a few seconds ago can currently mark the player as "not open" while a newer channel is already on screen. The newest player will own that status.
- The app tells the page it no longer needs the short wait from Part 1, so quick channel changes open without any delay.

## How I will check it

- Automated tests for the new rules: a press right after closing is delayed, not dropped; a request the app did not honour releases the lock; a stale "playing" state is cleared on the next press. Fire TV app rules get their own tests alongside the existing ones.
- I cannot run the Fire TV app here, so the on-device result is untested until you try it. After you publish, change channels quickly a dozen times; I will then read your TV's log to confirm there are no more "Play request ignored" lines and no locked state.

## Technical details

- `src/lib/native-playback.ts` and `src/lib/use-spatial-nav.ts`: call `window.StreamDeckNative.isPlayerOpen()` on the bridge object. The current code copies the method into a variable first, which Android rejects ("Java bridge method can't be invoked on a non-injected object"); the error is swallowed by the surrounding `try/catch`, so `check()` never closes a session. `background-gate.ts` already calls it correctly.
- `src/lib/external-player.ts`: record the time of the last play request and last close; new pure `launchDelay(now, closedAt, requestedAt, appNeedsWait)` mirroring the installed app's 1500 ms / 3000 ms windows plus a small margin. `launchNativeSession` waits that long before `play`, and a `confirmOpen` step (3 s, page visible, `isPlayerOpen()` false) releases and retries once.
- `src/lib/use-direct-playback.ts`: `run` releases a stale `activeSession` when the app reports no player, and shows a message instead of returning silently.
- `src/components/multi-view.tsx` and `src/components/video-player.tsx` use the same shared helpers.
- `native-app/android/.../MainActivity.kt` `Bridge.play` / `playMulti`: drop `lastPlayRequestAt` and `lastPlayerClosedAt` from the guard; set the open flag on acceptance (reset if `startActivity` throws); on refusal call `__streamDeckClosed`. New bridge method advertising that no wait is needed.
- `PlayerActivity.kt` / `MultiViewActivity.kt`: open status owned by the newest instance, so a late `onDestroy` of an older one cannot clear it. Pure helper with a JUnit test next to `MultiViewRecoveryTest`.
- Tests: extend `src/lib/native-playback.test.js`.
- Update `native-app/AGENTS.md` with the rule that play requests are never dropped silently.
