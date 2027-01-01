import { describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { mergeProgress, updateProgressCache } from "./progress-cache";

const oldRow = {
  playlistId: "playlist-a",
  itemKind: "movie",
  itemId: "jurassic-park",
  seriesId: null,
  season: null,
  episode: null,
  title: "Jurassic Park",
  posterUrl: null,
  positionSeconds: 268,
  durationSeconds: 6698,
  completed: false,
  external: false,
  updatedAt: "2027-01-01T22:00:00.000Z",
};

const stop = {
  playlistId: "playlist-a",
  itemKind: "movie",
  itemId: "jurassic-park",
  title: "Jurassic Park",
  positionSeconds: 3683,
  durationSeconds: 6698,
};

describe("immediate progress on Home", () => {
  test("the final stop position replaces the old percentage before the server answers", () => {
    const client = new QueryClient();
    client.setQueryData(["progress"], [oldRow]);
    updateProgressCache(client, stop);
    const row = client.getQueryData(["progress"])[0];
    expect(row.positionSeconds).toBe(3683);
    expect(Math.round((row.positionSeconds / row.durationSeconds) * 100)).toBe(55);
    expect(row.updatedAt).not.toBe(oldRow.updatedAt);
    client.clear();
  });

  test("the just-stopped title moves to the front without duplicating its row", () => {
    const other = { ...oldRow, itemId: "other", title: "Another movie", updatedAt: "2027-01-01T22:30:00.000Z" };
    const rows = mergeProgress([other, oldRow], stop, "2027-01-01T23:00:00.000Z");
    expect(rows.map((row) => row.itemId)).toEqual(["jurassic-park", "other"]);
    expect(rows).toHaveLength(2);
  });

  test("an external hand-off at zero keeps the real saved position", () => {
    const rows = mergeProgress([oldRow], { ...stop, positionSeconds: 0, durationSeconds: null, external: true });
    expect(rows[0].positionSeconds).toBe(268);
    expect(rows[0].durationSeconds).toBe(6698);
    expect(rows[0].external).toBe(true);
  });

  test("a final position in the ending stretch is marked completed", () => {
    const rows = mergeProgress([oldRow], { ...stop, positionSeconds: 6690 });
    expect(rows[0].completed).toBe(true);
  });
});
