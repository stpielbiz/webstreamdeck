import { expect, test } from "bun:test";
import { moveRecentFirst, recentItems, recordRecent, switchTargets } from "./recent-order";

const row = (itemId, playlistId = "one") => ({ itemId, playlistId, title: itemId, logoUrl: null });

test("revisiting a channel makes it newest without duplicates", () => {
  expect(moveRecentFirst([row("C"), row("B"), row("A")], row("B")).map(r => r.itemId)).toEqual(["B", "C", "A"]);
});
test("Multi-view keeps watch order even outside the current category", () => {
  const items = [{ id: "A", name: "A", categoryId: null, image: null }];
  expect(recentItems(items, [row("C"), row("B"), row("A")]).map(r => r.id)).toEqual(["C", "B", "A"]);
});
test("rapid watches retain selection order and ten channels per playlist", () => {
  let rows = [row("other", "two")];
  for (let i = 0; i < 12; i++) rows = recordRecent(rows, row(String(i)));
  expect(rows.filter(r => r.playlistId === "one").map(r => r.itemId)).toEqual(["11", "10", "9", "8", "7", "6", "5", "4", "3", "2"]);
  expect(rows.filter(r => r.playlistId === "two")).toEqual([row("other", "two")]);
});
test("the playback bar never offers the channel already on screen", () => {
  const rows = [row("B"), row("C"), row("A")];
  expect(switchTargets(rows, "B").map(r => r.itemId)).toEqual(["C", "A"]);
});
