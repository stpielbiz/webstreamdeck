# Clearer watch progress on movies and shows

## Problem
Progress is a thin 4px green line at the very bottom of each card or row. On focus, the green selection border sits on top of it in the same colour, so the bar disappears exactly when you look at it (Die Hard in both photos).

## New design
One shared progress indicator used everywhere (Continue watching, Franchise lists, Favourites, show episode lists, details):

```text
 Continue watching card            List row (Franchise, Favourites)
 +----------------------+          +--------------------------------------------+
 |       artwork        |          | [art] Die Hard                        [>]  |
 |                      |          |       1988 · Resume                        |
 |██████████░░░░░░░ 62% |          |       ██████████░░░░░░░░  1:15 of 2:11     |
 +----------------------+          +--------------------------------------------+
  Die Hard                          
  1:15 of 2:11 · 56 min left        
```

- Thicker bar (about 6px, 8px when focused), placed inside the card above the bottom edge so the focus border never covers it.
- Dark track with a light outline so it reads on any artwork; the filled part uses a bright, warm accent distinct from the green focus colour.
- Percentage chip on artwork cards; "1:15 of 2:11 · 56 min left" text under the title when focused, "56 min left" otherwise.
- In list rows the bar sits under the subtitle text, not on the row edge.
- Finished titles show a small "Watched" check instead of a full bar.

## Technical details
- New `src/components/watch-progress.tsx` (`WatchProgress` with `variant="overlay" | "inline"`, props position/duration).
- New tokens in `src/styles.css`: `--progress-fill`, `--progress-track`, `--progress-outline`.
- Replace ad-hoc bars in `tv.index.tsx`, `franchise-collection.tsx`, `franchise-list.tsx`, `tv.show.$id.tsx`, `series.$id.tsx`, `media.tsx`, favourites lists.
- Focused state via `group-focus-visible` / `group-data-[focused]` to grow the bar and show time text; no logic changes to saving or resume.
- Check on TV viewport with Playwright screenshots of a focused and unfocused card.
