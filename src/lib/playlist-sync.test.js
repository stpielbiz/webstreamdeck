import { describe, expect, it } from "vitest";
import { findResume, syncedResumeRows } from "./playlist-sync";

const row = (over) => ({ playlistId: "a", itemKind: "movie", itemId: "1", seriesId: null, season: null, episode: null, title: "EN - The Death of Robin Hood (2026)", posterUrl: null, positionSeconds: 0, durationSeconds: 7300, completed: false, external: false, updatedAt: "2026-12-05T00:00:00Z", ...over });

describe("resume point", () => {
  const older = row({ playlistId: "b", itemId: "4k", title: "4K - The Death of Robin Hood (2026)", positionSeconds: 1800, updatedAt: "2026-12-01T00:00:00Z" });
  const newer = row({ positionSeconds: 3111, updatedAt: "2026-12-06T04:00:00Z" });
  it("uses the newest stop from another playlist over an older one on this playlist", () => {
    expect(findResume([older, newer], "b", { itemId: "4k", title: "4K - The Death of Robin Hood (2026)" }, true)?.positionSeconds).toBe(3111);
  });
  it("keeps the playlist's own spot when sync is off", () => {
    expect(findResume([older, newer], "b", { itemId: "4k", title: "4K - The Death of Robin Hood (2026)" }, false)?.positionSeconds).toBe(1800);
  });
  it("Continue Watching shows the newest stop on this playlist's copy", () => {
    const rows = syncedResumeRows([older, newer], "b", true, [], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ itemId: "4k", positionSeconds: 3111 });
  });
});
