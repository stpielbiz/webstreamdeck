import { describe, expect, test } from "bun:test";
import { createNativeSession, playbackReturn } from "./native-playback";

describe("return to where playback started", () => {
  test("Home-started TV returns to Home, not the guide", () => {
    expect(playbackReturn("home")).toBe("/tv");
  });
  test("Favourite-started TV returns to Favourites", () => {
    expect(playbackReturn("favorites")).toBe("/tv/favorites");
  });
  test("guide-started TV stays at its selected channel", () => {
    expect(playbackReturn(undefined)).toBeNull();
    expect(playbackReturn("https://outside.example")).toBeNull();
  });
  for (const kind of ["movie", "episode"]) {
    test(`${kind}: saves exact stop position and returns once despite duplicate close/resume`, () => {
      const events = [];
      const session = createNativeSession({ live: false, onProgress: (p, d) => events.push([p, d]), cleanup: () => events.push("release"), onStop: () => events.push("origin") });
      session.progress(4545, 6698);
      session.close(); session.close(); session.end(); session.progress(0, 0);
      expect(events).toEqual([[4545, 6698], "release", [4545, 6698], "origin"]);
    });
  }
  test("live close returns once without writing movie progress", () => {
    const events = [];
    const session = createNativeSession({ live: true, onProgress: () => events.push("save"), cleanup: () => events.push("release"), onStop: () => events.push("origin") });
    session.progress(120, 180); session.close(); session.close();
    expect(events).toEqual(["release", "origin"]);
  });
  test("Next marks the episode watched and releases before starting the next; late close cannot navigate", () => {
    const events = [];
    const session = createNativeSession({ live: false, onProgress: (p, d) => events.push([p, d]), cleanup: () => events.push("release"), onStop: () => events.push("origin"), onEnded: () => events.push("next") });
    session.progress(1790, 1800); session.end(); session.close();
    expect(events).toEqual([[1790, 1800], "release", [1800, 1800], "next"]);
  });
  test("a movie end returns to its origin without a next handler", () => {
    let returns = 0;
    const session = createNativeSession({ live: false, cleanup: () => {}, onStop: () => returns++ });
    session.end(); session.close();
    expect(returns).toBe(1);
  });
  test("invalid progress never overwrites the latest valid stop point", () => {
    const saved = [];
    const session = createNativeSession({ live: false, onProgress: (p, d) => saved.push([p, d]), cleanup: () => {}, onStop: () => {} });
    session.progress(300, 1000); session.progress(NaN, Infinity); session.close();
    expect(saved).toEqual([[300, 1000], [300, 1000]]);
  });
});

// The receiver check reproduces Android's injected-object requirement rather than a loose function mock.
describe("channel launch recovery", () => {
  test("older app cooldown delays a genuine press; new apps need no delay", async () => {
    const { launchDelay } = await import("./native-launch");
    expect(launchDelay(11300, 10000, 6000, true)).toBe(300);
    expect(launchDelay(10000, 8000, 9000, true)).toBe(2100);
    expect(launchDelay(10000, 10000, 10000, false)).toBe(0);
    expect(launchDelay(20000, 10000, 10000, true)).toBe(0);
  });
});
