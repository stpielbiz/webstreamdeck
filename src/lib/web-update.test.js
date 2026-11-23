import { test, expect } from "bun:test";
import { safeToReloadAt } from "./web-update";
test("a new site version never reloads Live TV after leaving a channel", () => {
  expect(safeToReloadAt("/tv/live")).toBe(false);
});
test("a new site version can reload on the TV home screen", () => {
  expect(safeToReloadAt("/tv")).toBe(true);
});
