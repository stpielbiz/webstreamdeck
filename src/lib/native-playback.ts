import { hasNativePlayer, playNative, resetNativeLaunch } from "./external-player";
import { markPlayerOpen } from "./background-gate";
import { trace } from "./debug-log";
import type { NativePlayRequest } from "./external-player";

/** A session owns the bridge callbacks until Stop or End, never both. */
export function createNativeSession(options: {
  live: boolean;
  onProgress?: ((position: number, duration: number | null) => void) | undefined;
  onStop: () => void;
  onEnded?: (() => void) | undefined;
  cleanup: () => void;
}) {
  let finished = false;
  let position = 0;
  let duration: number | null = null;
  return {
    progress(p: number, d: number) {
      if (finished || options.live || !Number.isFinite(p) || p < 0) return;
      position = p;
      if (Number.isFinite(d) && d > 0) duration = d;
      options.onProgress?.(position, duration);
    },
    close() {
      if (finished) return;
      finished = true;
      options.cleanup();
      if (!options.live && position > 0) options.onProgress?.(position, duration);
      options.onStop();
    },
    end() {
      if (finished) return;
      finished = true;
      options.cleanup();
      if (!options.live && duration) options.onProgress?.(duration, duration);
      if (options.onEnded) options.onEnded();
      else options.onStop();
    },
  };
}

export function playbackReturn(from: string | undefined): "/tv" | "/tv/favorites" | null {
  return from === "home" ? "/tv" : from === "favorites" ? "/tv/favorites" : null;
}

export type NativeSessionRequest = NativePlayRequest & {
  onProgress?: ((position: number, duration: number | null) => void) | undefined;
  onStop?: (() => void) | undefined;
  onEnded?: (() => void) | undefined;
  onChannelSwitched?: ((title: string) => void) | undefined;
};

export let activeSession: { close: () => void } | null = null;

/** No DOM layer: the screen that launched playback stays underneath the TV player. */
export function launchNativeSession(request: NativeSessionRequest, trigger: HTMLElement | null = null) {
  if (!hasNativePlayer() || activeSession) return false;
  const launchedAt = Date.now();
  let observedOpen = false;
  let hidden = false;
  let timer: number | undefined;
  const cleanup = () => {
    if (activeSession !== session) return;
    activeSession = null;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", visibility);
    window.__streamDeckProgress = undefined;
    window.__streamDeckClosed = undefined;
    window.__streamDeckEnded = undefined;
    window.__streamDeckResumed = undefined;
    window.__streamDeckChannelSwitched = undefined;
    resetNativeLaunch();
    markPlayerOpen(false);
    trace("Direct player: session released");
  };
  const session = createNativeSession({
    live: request.live,
    onProgress: request.onProgress,
    onEnded: request.onEnded,
    cleanup,
    onStop: () => {
      request.onStop?.();
      window.requestAnimationFrame(() => {
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      });
    },
  });
  const check = (resumed = false) => {
    if (document.hidden) return;
    try {
      const isOpen = window.StreamDeckNative?.isPlayerOpen;
      if (isOpen) {
        if (isOpen()) observedOpen = true;
        else if (resumed || observedOpen || hidden || Date.now() - launchedAt > 5000) session.close();
      } else if (hidden) session.close();
    } catch { /* The explicit close message remains the primary signal. */ }
  };
  const visibility = () => { if (document.hidden) hidden = true; else check(); };
  activeSession = session;
  window.__streamDeckProgress = session.progress;
  window.__streamDeckClosed = session.close;
  window.__streamDeckEnded = session.end;
  window.__streamDeckResumed = () => check(true);
  window.__streamDeckChannelSwitched = request.onChannelSwitched;
  document.addEventListener("visibilitychange", visibility);
  try {
    if (!playNative(request)) { cleanup(); return false; }
    markPlayerOpen(true);
    timer = window.setInterval(check, 1000);
    trace("Direct player: launched without a web player screen");
    return true;
  } catch (error) { cleanup(); throw error; }
}

