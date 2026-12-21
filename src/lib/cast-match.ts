import { lookupKeyFor } from "./title-key";

export interface CastHits { exact: Set<string>; anyYear: Set<string> }

/** Index the saved-details keys ("speed", "speed|1994") returned for an actor. */
export function castHitIndex(keys: readonly string[] | undefined): CastHits {
  const exact = new Set(keys ?? []);
  const anyYear = new Set<string>();
  for (const key of exact) anyYear.add(key.split("|")[0] ?? key);
  return { exact, anyYear };
}

/**
 * Whether a playlist title is one of the actor's saved titles. A playlist
 * entry with a year matches its own year or details saved without one; an
 * entry without a year matches the title in any year.
 */
export function matchesCastHit(name: string, hits: CastHits): boolean {
  if (hits.exact.size === 0) return false;
  const { key, year } = lookupKeyFor(name);
  if (hits.exact.has(key)) return true;
  const slug = key.split("|")[0] ?? key;
  return year ? hits.exact.has(slug) : hits.anyYear.has(slug);
}

/** Title matches first, then titles found through an actor; never cut off before `limit`. */
export function orderSearchMatches<T>(items: readonly T[], byTitle: (item: T) => boolean, byActor: (item: T) => boolean, limit: number): T[] {
  const titles: T[] = [];
  const actors: T[] = [];
  for (const item of items) {
    if (byTitle(item)) titles.push(item);
    else if (byActor(item)) actors.push(item);
  }
  return [...titles, ...actors].slice(0, limit);
}
