# Fix actor search missing titles (Jumanji for "Dwayne")

## What I found

- The saved details are correct: both newer Jumanji movies are stored with Dwayne Johnson in the cast (98 movies and 9 shows have a "Dwayne" in total).
- The search never receives them. The lookup that asks the shared details store "which titles have this actor?" fails on every call with a database error (`operator does not exist: text[] ~~* unknown`), and the search screen silently ignores the failure.
- So actor search has only been finding titles whose details happen to be saved on that device already. Titles the device has not filled in yet (Jumanji here, Speed last time) are missed. Raising the limit from 30 to 100 last time was a real limit, but it was not the whole cause.

## Changes

1. Add a small database function that returns the saved titles whose cast contains the typed name, for movies and shows, with the same read access signed-in users already have.
2. Make the actor lookup in search call that function instead of the failing filter.
3. Stop hiding a failed actor lookup: record it in the app log, and retry it the next time the same name is searched.
4. Check with the real data that "Dwayne" returns the Jumanji titles and "Sandra Bullock" returns Speed, and that the search function answers without an error.

## Technical details

- Migration: `public.search_titles_by_cast(q text)` — `STABLE`, `SECURITY INVOKER`, `SET search_path = public`, returns `(item_kind text, lookup_key text)` using `EXISTS (SELECT 1 FROM unnest(cast_names) AS name WHERE name ILIKE '%' || escaped_q || '%')`, capped at 1000 rows; `GRANT EXECUTE` to `authenticated` only.
- `src/lib/metadata.functions.ts`: `searchTitlesByCast` calls `context.supabase.rpc("search_titles_by_cast", { q })` once and splits the rows into `movie` / `series`; return shape unchanged, so `cast-match.ts` and `global-search.tsx` matching stay as they are.
- `src/components/global-search.tsx`: log `castHits.error` once per query; no layout change.
- Verification: run the function through a database query for "dwayne" and "sandra bullock", then the newest build entry and `bun test src/lib`.

## Not changed

- Search layout, the 100-result limit and "Show all" button, and how titles are matched to saved details.
- No Fire TV app update is needed.
