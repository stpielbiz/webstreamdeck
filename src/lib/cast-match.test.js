import { describe, expect, test } from "bun:test";
import { castHitIndex, matchesCastHit, orderSearchMatches } from "./cast-match";

describe("actor search", () => {
  const bullock = castHitIndex(["speed|1994", "gravity", "crash|2004"]);
  test("Speed is found for Sandra Bullock with or without the year in the playlist name", () => {
    expect(matchesCastHit("EN - Speed (1994)", bullock)).toBe(true);
    expect(matchesCastHit("Speed 4K", bullock)).toBe(true);
    expect(matchesCastHit("Gravity (2013)", bullock)).toBe(true);
  });
  test("a same-named title from another year is not the actor's", () => {
    expect(matchesCastHit("Crash (1996)", bullock)).toBe(false);
    expect(matchesCastHit("Speed Kills (2018)", bullock)).toBe(false);
    expect(matchesCastHit("Speed", castHitIndex([]))).toBe(false);
  });
  test("all of an actor's titles are listed, beyond the first 30", () => {
    const films = Array.from({ length: 40 }, (_, i) => `Film ${i}`);
    const found = orderSearchMatches(films, () => false, () => true, 100);
    expect(found).toHaveLength(40);
    expect(orderSearchMatches(["With actor", "Title match"], (t) => t === "Title match", () => true, 100)).toEqual(["Title match", "With actor"]);
  });
});
