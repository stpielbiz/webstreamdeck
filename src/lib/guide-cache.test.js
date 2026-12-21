import { describe, expect, test, jest } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { configureGuideCache, guideKey, GUIDE_COVERAGE_MS, GUIDE_TTL, GUIDE_RETRY_MS, GUIDE_RETENTION_MS, needsGuide, mergeGuideEntries, mergeNowNext, restoreGuideData, webGuideFreshFor } from "./guide-cache";

const now = Date.parse("2026-12-21T20:00:00Z");
const programme = { title: "Parents' favourite show", start: new Date(now - 60000).toISOString(), end: new Date(now + 3600000).toISOString() };
const saved = { channel1: { p: [programme], at: now } };

describe("downloaded guide reuse", () => {
  test("fresh short listings do not download again on return", () => {
    expect(needsGuide(saved.channel1, now + 60000)).toBe(false);
    expect(needsGuide({ p: [{ ...programme, end: new Date(now + GUIDE_TTL + 1000).toISOString() }], at: now }, now + GUIDE_TTL)).toBe(true);
    expect(GUIDE_RETRY_MS).toBe(6 * 3600000);
  });
  test("listings saved through tomorrow are not downloaded again the next day", () => {
    const day = 24 * 3600000;
    const throughTomorrow = { p: [programme, { ...programme, start: programme.end, end: new Date(now + 2 * day).toISOString() }], at: now };
    expect(needsGuide(throughTomorrow, now + day)).toBe(false);
    expect(needsGuide(throughTomorrow, now + 2 * day - GUIDE_COVERAGE_MS)).toBe(false);
    expect(needsGuide(throughTomorrow, now + 2 * day - GUIDE_COVERAGE_MS + 1)).toBe(true);
  });
  test("a shorter refresh keeps the later listings already saved", () => {
    const later = { title: "Tomorrow's show", start: new Date(now + 20 * 3600000).toISOString(), end: new Date(now + 21 * 3600000).toISOString() };
    const merged = mergeGuideEntries({ channel1: { p: [programme, later], at: now } }, [{ channelId: "channel1", programmes: [programme] }], now + 60000);
    expect(merged.channel1.p).toEqual([programme, later]);
  });
  test("channels without listings wait six hours before asking again", () => {
    expect(needsGuide({ p: [], at: now }, now + GUIDE_RETRY_MS - 1)).toBe(false);
    expect(needsGuide({ p: [], at: now }, now + GUIDE_RETRY_MS)).toBe(true);
    expect(needsGuide(undefined, now)).toBe(true);
  });
  test("empty refresh keeps usable programmes and throttles retry", () => {
    const merged = mergeGuideEntries(saved, [{ channelId: "channel1", programmes: [] }], now + 60000);
    expect(merged.channel1.p).toEqual([programme]);
    expect(needsGuide(merged.channel1, now + 120000)).toBe(false);
  });
  test("finished programmes are pruned without clearing other channels", () => {
    const merged = mergeGuideEntries({ ...saved, ended: { p: [{ ...programme, end: new Date(now - 1).toISOString() }], at: now } }, [], now);
    expect(merged.ended.p).toEqual([]);
    expect(merged.channel1.p).toEqual([programme]);
  });
  test("TV and web guides retain data beyond five minutes away", () => {
    jest.useFakeTimers();
    const client = new QueryClient();
    try {
      configureGuideCache(client);
      for (const key of [guideKey("parents"), ["web-guide", "parents", "channel1"]]) {
        client.setQueryData(key, saved);
        const observer = new QueryObserver(client, { queryKey: key, enabled: false });
        const unsubscribe = observer.subscribe(() => {});
        unsubscribe();
        jest.advanceTimersByTime(6 * 60000);
        expect(client.getQueryData(key)).toEqual(saved);
        expect(client.getQueryDefaults(key).gcTime).toBe(GUIDE_RETENTION_MS);
      }
    } finally { client.clear(); jest.useRealTimers(); }
  });
  test("local restoration returns the guide without any provider call", async () => {
    const client = new QueryClient();
    configureGuideCache(client);
    let reads = 0;
    const restored = await restoreGuideData(client, "parents", async () => { reads++; return { data: saved, at: now }; });
    expect(restored).toEqual(saved);
    expect(client.getQueryState(guideKey("parents")).dataUpdatedAt).toBe(now);
    await restoreGuideData(client, "parents", async () => { throw new Error("Should reuse memory"); });
    expect(reads).toBe(1);
    expect(client.getQueryData(guideKey("other-playlist"))).toBeUndefined();
    client.clear();
  });
  test("restoration never overwrites a newer in-flight guide update", async () => {
    const client = new QueryClient();
    configureGuideCache(client);
    const fresh = { channel2: { p: [programme], at: now + 1 } };
    const restored = await restoreGuideData(client, "parents", async () => {
      client.setQueryData(guideKey("parents"), fresh);
      return { data: saved, at: now };
    });
    expect(restored).toEqual(fresh);
    client.clear();
  });
  test("web guide preserves existing listings on empty provider responses", () => {
    const old = [{ channelId: "channel1", now: programme, next: null }];
    expect(mergeNowNext(old, [{ channelId: "channel1", now: null, next: null }], now)).toEqual(old);
    expect(mergeNowNext(old, [], now)).toEqual(old);
  });
  test("restoring a web guide does not give old listings another four hours", () => {
    const web = { rows: [{ channelId: "channel1", now: { ...programme, end: new Date(now + GUIDE_TTL * 2).toISOString() }, next: null }], at: now };
    expect(webGuideFreshFor(web, now + GUIDE_TTL - 60000)).toBe(60000);
    expect(webGuideFreshFor(web, now + GUIDE_TTL)).toBe(0);
  });
});