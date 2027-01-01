import { hasNativePlayer, playNative, resetNativeLaunch } from "./external-player";
import { markPlayerOpen } from "./background-gate";
import { trace } from "./debug-log";
import { toast } from "sonner";
import { nativeOpen, nativeLaunchDelay, noteNativeClose, noteNativeRequest } from "./native-launch";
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
  multi?: Array<{ url: string; title: string }> | undefined;
  onProgress?: ((position: number, duration: number | null) => void) | undefined;
  onStop?: (() => void) | undefined;
  onEnded?: (() => void) | undefined;
  onChannelSwitched?: ((title: string) => void) | undefined;
};

export let activeSession: { close: () => void } | null = null;
let launchPending = false;

/** A real player stays exclusive; a lost close/launch message must not block the next press. */
export function recoverNativeSession() {
  if (activeSession && !launchPending && nativeOpen() === false) activeSession.close();
}

/** No DOM layer: the screen that launched playback stays underneath the TV player. */
export function launchNativeSession(request: NativeSessionRequest, trigger: HTMLElement | null = null) {
  recoverNativeSession();
  if (!hasNativePlayer() || activeSession) return false;
  let launchedAt = 0;
  let attempts = 0;
  let cancelled = false;
  let launchTimer: number | undefined;
  const notice = toast.loading("Starting playback…");
  launchPending = true;
  let observedOpen = false;
  let hidden = false;
  let timer: number | undefined;
  const cleanup = () => {
    if (activeSession !== session) return;
    activeSession = null;
    cancelled = true;
    launchPending = false;
    window.clearTimeout(launchTimer);
    toast.dismiss(notice);
    noteNativeClose();
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", visibility);
    window.__streamDeckLaunchFailed = undefined;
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
  const fail = () => {
    cleanup(); // A failed launch is not Stop: do not navigate away from the originating screen.
    toast.error("Couldn't start this channel. Press OK to try again.");
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
  const schedule = () => {
    launchPending = true;
    launchTimer = window.setTimeout(() => {
      if (cancelled) return;
      attempts++;
      launchedAt = Date.now();
      noteNativeRequest();
      trace("Direct player: requesting launch", { attempt: attempts });
      try {
        if (request.multi) window.StreamDeckNative!.playMulti!(JSON.stringify(request.multi));
        else if (!playNative(request)) { fail(); return; }
        markPlayerOpen(true);
      } catch { fail(); }
    }, nativeLaunchDelay());
  };
  const check = (resumed = false) => {
    if (document.hidden || cancelled || !launchedAt) return;
    const open = nativeOpen();
    if (open === true) {
      observedOpen = true;
      launchPending = false;
      toast.dismiss(notice);
    } else if (open === false) {
      if (observedOpen || hidden) session.close();
      else if (Date.now() - launchedAt >= 3000) {
        if (attempts < 2) { launchedAt = 0; schedule(); }
        else fail();
      }
    } else if (resumed && hidden) session.close();
    else if (Date.now() - launchedAt >= 6000) fail();
  };
  const visibility = () => { if (document.hidden) hidden = true; else check(); };
  activeSession = session;
  window.__streamDeckLaunchFailed = fail;
  window.__streamDeckProgress = session.progress;
  window.__streamDeckClosed = session.close;
  window.__streamDeckEnded = session.end;
  window.__streamDeckResumed = () => check(true);
  window.__streamDeckChannelSwitched = request.onChannelSwitched;
  document.addEventListener("visibilitychange", visibility);
  schedule();
  timer = window.setInterval(check, 250);
  return true;
}
