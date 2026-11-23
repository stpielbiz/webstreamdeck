import { test, expect } from "bun:test";
import { favouriteCategoryIdSet, matchingCategoryRows } from "./category-favourites";
const rows = [{ playlistId: "a", itemKind: "live_category", itemId: "950", title: "|NA| USA SPORTS" }];
test("a category starred on another playlist shows when names match", () => {
  expect([...favouriteCategoryIdSet(rows, "b", [{ id: "77", name: "|NA| USA  sports" }, { id: "78", name: "Other" }])]).toEqual(["77"]);
});
test("removing a category removes it from every playlist", () => {
  expect(matchingCategoryRows(rows, "b", { id: "77", name: "|NA| USA SPORTS" }).length).toBe(1);
});
