import { describe, expect, test } from "bun:test";
import { isMissingScreenFile, loadingMessage, noteReload, takeReloadReason } from "./app-loading";

function memoryStore() {
  const values = new Map();
  return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => void values.set(k, v), removeItem: (k) => void values.delete(k) };
}

describe("loading screen text", () => {
  test("each situation has its own line", () => {
    expect(loadingMessage("start")).toBe("Preparing your content…");
    expect(loadingMessage("wake")).toBe("Updating your content…");
    expect(loadingMessage("update")).toBe("Updating to the latest version…");
  });
});

describe("restart reasons", () => {
  test("a restart the page asked for is named on the next start", () => {
    const store = memoryStore();
    noteReload("manual update check", store, 1_000);
    expect(takeReloadReason(store, 5_000)).toBe("manual update check");
  });

  test("the reason is reported once only", () => {
    const store = memoryStore();
    noteReload("new version", store, 1_000);
    takeReloadReason(store, 2_000);
    expect(takeReloadReason(store, 3_000)).toContain("not requested by the page");
  });

  test("an old note does not explain a much later restart", () => {
    const store = memoryStore();
    noteReload("new version", store, 0);
    expect(takeReloadReason(store, 10 * 60_000)).toContain("not requested by the page");
  });

  test("a start with no note is reported as not requested by the page", () => {
    expect(takeReloadReason(memoryStore(), 0)).toContain("not requested by the page");
  });

  test("missing files from an older version are recognised", () => {
    expect(isMissingScreenFile("Failed to fetch dynamically imported module: https://x/assets/tv-abc.js")).toBe(true);
    expect(isMissingScreenFile("Network request failed")).toBe(false);
  });
});
