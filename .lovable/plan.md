# Keep the TV guide available when returning

## What I found

The guide should not disappear simply because someone leaves Live TV and comes back.

- The TV guide marks its data fresh indefinitely, but does not specify how long to keep it in memory. The shared query client also has no guide retention setting. Freshness and retention are separate: an unused guide can be discarded under the library’s default retention behaviour.
- Device storage is restored once at app startup. Returning to Live TV does not restore a guide that has since disappeared from memory; the current guide query returns an empty object instead.
- Large guide saves wait at least a minute and longer while navigation is busy. That protects remote navigation, but leaves a gap before the latest guide reaches device storage.
- A channel whose listings end within three hours is considered due for another download even if those listings were fetched moments ago. A provider offering only short listings can therefore be requested again on each visit.
- The web Live TV screen has a separate schedule query with a five-minute freshness setting, so it needs checking alongside the TV screen.
- The newest available log upload is from December 21 at 01:20 UTC, not this afternoon. It shows a guide save at 00:28, followed by an empty guide at 01:19. This supports a retention/restoration problem, but does not prove what happened on your parents’ device today.

## Proposed behaviour

1. Keep downloaded guide data in memory for 12 hours after it is no longer being viewed. Returning during that period immediately shows the saved programmes.
2. If memory no longer contains the guide, restore that playlist’s saved guide from the device before requesting it again. Do not restore unrelated movie or show data.
3. Retain existing programmes while new listings load. Refreshing must never replace the visible guide with an empty loading screen or erase usable listings after an empty or failed provider response.
4. Reuse recently fetched short listings instead of repeatedly requesting them. Use four hours as the normal guide freshness period; permit a smaller, 30-minute retry only when there is no usable current/future coverage. No automatic polling while Live TV is closed.
5. Keep device saves deferred and lightweight. Ensure a pending save uses the newest retained guide rather than data from a discarded query. Leaving a section must not trigger a large synchronous save.
6. Apply equivalent saved-data behaviour to the web guide without changing playback, favourites ownership, or movie/show refresh timing.

## Technical work

- Define shared guide retention and freshness rules near the existing guide helpers.
- Set guide query defaults before hydration or background merges can create an unobserved guide entry; use consistent options for the TV observer.
- Add targeted IndexedDB restoration for a missing guide and avoid publishing an empty guide as a successful replacement during restoration.
- Update `needsGuide` to respect fetch age as well as programme coverage, and preserve valid existing programmes in merges when a refresh returns no usable replacement.
- Inspect the web `epg` query’s keys and time windows; reuse the playlist guide where practical, or give its schedule cache equivalent retention and persistence.
- Add diagnostic notes for guide restoration, retention loss, coverage/freshness decisions and refresh completion, including counts and elapsed time but no provider credentials.

## Verification

- Test that a guide survives leaving and returning beyond the default unused-query retention interval.
- Test restoration from device storage without another provider request.
- Test that freshly downloaded short listings are reused, expired coverage retries on the proposed schedule, and failed/empty refreshes preserve usable programmes.
- Test playlist separation and that Live TV does not start movie/show downloads.
- Check Live TV → Home → Live TV and playback → Back with a usable signed-in browser session. If none is available, report that limitation rather than claiming device verification.
- Check updated logs after the user repeats the same navigation on Fire TV; physical-device smoothness remains a separate verification step.

## Scope

No changes to favourite selections, account settings, native playback or subscription rules. No database schema changes and no automatic downloads for closed sections.
