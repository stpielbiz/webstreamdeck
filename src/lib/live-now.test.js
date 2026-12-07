import { test, expect } from "bun:test";
import { pickLiveGames, nowOnChannels } from "./live-now.ts";

const now = Date.parse("2026-11-27T01:00:00Z");
const g = (id, state, minsFromNow, league = "NHL") => ({ id, league, state, startsAt: new Date(now + minsFromNow * 60_000).toISOString(), matchup: id, detail: "", endedAt: null, teams: [], broadcasts: [] });

test("keeps games in progress and those starting within 45 minutes, drops finished and later ones", () => {
  const out = pickLiveGames([g("live", "in", -30), g("soon", "pre", 40), g("later", "pre", 50), g("done", "post", -200)], now);
  expect(out.map((x) => x.id)).toEqual(["live", "soon"]);
});

test("live games come before upcoming ones, picked leagues first, capped at 8", () => {
  const games = [g("soon", "pre", 10, "NHL"), g("nba", "in", -5, "NBA"), g("nhl", "in", -5, "NHL")];
  expect(pickLiveGames(games, now, ["NHL"]).map((x) => x.id)).toEqual(["nhl", "nba", "soon"]);
  expect(pickLiveGames(Array.from({ length: 12 }, (_, i) => g(`x${i}`, "in", -i)), now)).toHaveLength(8);
});

test("now on channels only lists programmes airing right now", () => {
  const guide = { a: { p: [{ title: "News", start: new Date(now - 60_000).toISOString(), end: new Date(now + 60_000).toISOString() }] }, b: { p: [{ title: "Later", start: new Date(now + 60_000).toISOString(), end: new Date(now + 120_000).toISOString() }] } };
  expect(nowOnChannels(guide, ["a", "b"], now).map((x) => x.title)).toEqual(["News"]);
});
import { scheduleRefreshMs, SCHEDULE_LIVE_MS, SCHEDULE_QUIET_MS } from "./live-now";
test("league games refresh every 2 minutes while a game is live", () => {
  expect(scheduleRefreshMs({ nhl: [{ state: "in", startsAt: new Date().toISOString() }] }, Date.now())).toBe(SCHEDULE_LIVE_MS);
});
test("league games refresh every 30 minutes when nothing is live or starting soon", () => {
  const now = Date.now();
  expect(scheduleRefreshMs({ nhl: [{ state: "pre", startsAt: new Date(now + 5 * 3600_000).toISOString() }, { state: "post", startsAt: new Date(now - 5 * 3600_000).toISOString() }] }, now)).toBe(SCHEDULE_QUIET_MS);
});
