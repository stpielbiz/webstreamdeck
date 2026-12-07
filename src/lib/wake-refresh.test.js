import { test, expect } from "bun:test";
import { wakeTarget, WAKE_AFTER_MS } from "./wake-refresh";
test("long absence on a TV screen returns to TV Home", () => {
  expect(wakeTarget(WAKE_AFTER_MS + 1, "/tv/live")).toBe("/tv");
  expect(wakeTarget(WAKE_AFTER_MS + 1, "/movies")).toBe("/dashboard");
});
test("short absence stays on the same screen", () => {
  expect(wakeTarget(5 * 60_000, "/tv/live")).toBe(null);
});
