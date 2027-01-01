import { expect, test, spyOn } from "bun:test";
import { launchNativeSession, activeSession, recoverNativeSession } from "./native-playback";

let base = 1_000_000;
async function withTV(work, immediate = true) {
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  const oldRAF = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = fn => { fn(); return 0; };
  let now = (base += 100_000);
  const clock = spyOn(Date, "now").mockImplementation(() => now);
  const timers = new Map();
  const checks = new Map();
  let id = 0;
  let open = false;
  let plays = 0;
  let accept = true;
  const bridge = {
    immediatePlayback() { if (this !== bridge) throw new Error("detached bridge"); return immediate; },
    isPlayerOpen() { if (this !== bridge) throw new Error("detached bridge"); return open; },
    play() { plays++; if (accept) open = true; },
    playMulti() { plays++; if (accept) open = true; },
  };
  globalThis.window = {
    StreamDeckNative: bridge,
    addEventListener() {},
    requestAnimationFrame(fn) { fn(); },
    setTimeout(fn, ms) { const key = ++id; timers.set(key, { fn, at: now + ms }); return key; },
    clearTimeout(key) { timers.delete(key); },
    setInterval(fn) { const key = ++id; checks.set(key, fn); return key; },
    clearInterval(key) { checks.delete(key); },
  };
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  const advance = (ms) => {
    now += ms;
    for (const [key, task] of [...timers]) if (task.at <= now) { timers.delete(key); task.fn(); }
    for (const check of [...checks.values()]) check();
  };
  const request = { url: "https://example.test/live", title: "Channel", live: true, startPosition: 0 };
  try {
    await work({ request, advance, setOpen: value => { open = value; }, setAccept: value => { accept = value; }, count: () => plays });
  } finally {
    activeSession?.close();
    clock.mockRestore();
    globalThis.window = oldWindow;
    globalThis.document = oldDocument;
    globalThis.requestAnimationFrame = oldRAF;
  }
}

test("15 rapid close/open cycles start every channel with no duplicate player", async () => {
  await withTV(({ request, advance, setOpen, count }) => {
    for (let i = 0; i < 15; i++) {
      expect(launchNativeSession(request)).toBe(true);
      advance(0);
      expect(count()).toBe(i + 1);
      expect(launchNativeSession(request)).toBe(false);
      setOpen(false);
      window.__streamDeckClosed();
      expect(activeSession).toBeNull();
    }
  });
});

test("legacy app: OK immediately after close is held and then sent, never dropped", async () => {
  await withTV(({ request, advance, setOpen, count }) => {
    launchNativeSession(request); advance(0);
    advance(5000); setOpen(false); window.__streamDeckClosed();
    launchNativeSession(request); advance(0);
    expect(count()).toBe(1);
    advance(1600);
    expect(count()).toBe(2);
  }, false);
});

test("ignored request retries once then releases the lock without navigating", async () => {
  await withTV(({ request, advance, setAccept, count }) => {
    setAccept(false);
    let navigations = 0;
    launchNativeSession({ ...request, onStop: () => navigations++ });
    advance(0); advance(3000); advance(0); advance(3000);
    expect(count()).toBe(2);
    expect(activeSession).toBeNull();
    expect(navigations).toBe(0);
    setAccept(true);
    expect(launchNativeSession(request)).toBe(true);
    advance(0);
    expect(count()).toBe(3);
  });
});

test("lost close callback is recovered on the next press, using the bridge receiver", async () => {
  await withTV(({ request, advance, setOpen, count }) => {
    launchNativeSession(request); advance(0);
    setOpen(false);
    recoverNativeSession();
    expect(activeSession).toBeNull();
    expect(launchNativeSession(request)).toBe(true);
    advance(0);
    expect(count()).toBe(2);
  });
});

test("native refusal immediately releases the lock; Multi-view uses the same controller", async () => {
  await withTV(({ request, advance, setAccept }) => {
    setAccept(false);
    launchNativeSession({ ...request, multi: [{ url: request.url, title: "Channel" }] });
    advance(0);
    window.__streamDeckLaunchFailed();
    expect(activeSession).toBeNull();
    expect(window.__streamDeckLaunchFailed).toBeUndefined();
  });
});
