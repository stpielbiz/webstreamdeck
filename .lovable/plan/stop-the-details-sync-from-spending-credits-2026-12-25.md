# Stop the details sync from spending credits

## What happened

- Today (Dec 24) this app used 36.5 credits on AI, in 308 AI requests between about 2:45 pm and 3:35 pm your time. Over the last two weeks AI was 37.5 credits in total, so almost all of it was today.
- At 1:52 pm a new account (anniestp21@gmail.com) added a playlist called "living" and its movies and shows began syncing.
- That playlist was not already covered by the saved details. It added 29,584 titles that had never been saved before: 9,719 were found in the free movie database, and 19,865 were not.
- Most of the titles not found are adult videos with no year (15,191 of them). Whenever the free movie database does not know a title, the app asks the AI to guess its genres, year and actors, 25 titles at a time. That guessing is what used the credits.
- The AI requests stopped at 3:35 pm. Your workspace balance now shows 4 credits left, so the requests most likely stopped because the credits ran out. The remaining titles were saved with no details.
- Titles that already had saved details were reused and cost nothing. Every title from today is now saved too, so syncing this playlist again will not ask the AI again.

## What I would change

1. Syncing movies and shows never asks the AI. A title the free movie database does not know is saved once as "no details found" and still appears in the catalogue under its playlist category, with no poster or cast.
2. Remove the AI guess from all four places that fill in title details (background fill-in, full update, opening a title, search), so none of them can spend credits.
3. Keep everything already saved, including the 5,208 titles the AI described in the past.
4. Add an automated check: when the free movie database has no match, no AI request is made and the title is saved as "no details found".

## Not changed

- The Franchise lookup (related movies for one title) still uses AI, once per title, only when someone opens a title. Tell me if you want that off as well.
- No Fire TV app update is needed.

## About being credited

I cannot add credits or decide a refund from here. Lovable Support reviews those requests at https://lovable.dev/support. Send them this project's link, the date (Dec 24, 2026, 19:45 to 20:35 UTC), and the figures above: 308 AI requests, 36.5 credits, triggered by one new playlist sync. Whether they credit you is their decision.

## Technical details

- `src/lib/metadata.server.ts`: `resolveTitles` drops the `aiClassify` fallback; leftovers after TMDB are upserted with `source: "none"`, `cast_checked: true`. Remove `aiClassify`, `AI_GENRES`, `AI_BATCH` and the `lovable` key parameter.
- `src/lib/metadata.functions.ts`: remove `lovable: process.env["LOVABLE_API_KEY"]` from the four `resolveTitles` callers.
- New test beside the existing ones in `src/lib` covering the no-AI rule.
- Memory: save the rule "title details never use AI; unknown titles stay without details".

## Optional ideas

- Skip the details lookup entirely for adult categories, which would also save the free movie database lookups and sync time.
