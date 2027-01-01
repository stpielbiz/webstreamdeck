/** Installed older TV apps reject requests during these windows. Never drop the user's press. */
export function launchDelay(now: number, closedAt: number, requestedAt: number, needsWait: boolean) {
  if (!needsWait) return 0;
  return Math.max(0, closedAt > 0 ? closedAt + 1600 - now : 0, requestedAt > 0 ? requestedAt + 3100 - now : 0);
}

/** Android bridge methods must be invoked on the injected object, never detached. */
export function nativeOpen(): boolean | undefined {
  try {
    if (typeof window === "undefined" || !window.StreamDeckNative?.isPlayerOpen) return undefined;
    return window.StreamDeckNative.isPlayerOpen();
  } catch { return undefined; }
}

let closedAt = 0;
let requestedAt = 0;
export function noteNativeClose() { closedAt = Date.now(); }
export function noteNativeRequest() { requestedAt = Date.now(); }
export function nativeLaunchDelay() {
  let needsWait = true;
  try { needsWait = window.StreamDeckNative?.immediatePlayback?.() !== true; } catch { /* Older app. */ }
  return launchDelay(Date.now(), closedAt, requestedAt, needsWait);
}
