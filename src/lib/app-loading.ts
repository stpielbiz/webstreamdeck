import { useSyncExternalStore } from "react";

/** Why the full-screen loading screen is showing. */
export type LoadingReason = "start" | "wake" | "update";

/** The one line of text under the loading animation. */
export function loadingMessage(reason: LoadingReason): string {
  if (reason === "wake") return "Updating your content…";
  if (reason === "update") return "Updating to the latest version…";
  return "Preparing your content…";
}

const REASON_KEY = "streamdeck.reloadReason";
/** A noted reason only explains a restart that follows it closely. */
const REASON_MAX_AGE_MS = 2 * 60_000;
type ReasonStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Called just before the page restarts itself, so the next start can say why. */
export function noteReload(reason: string, storage: ReasonStore = window.localStorage, now = Date.now()) {
  try { storage.setItem(REASON_KEY, JSON.stringify({ reason, at: now })); } catch { /* storage full */ }
}

/** Reads (once) why the page last restarted; restarts the page did not ask for are named as such. */
export function takeReloadReason(storage: ReasonStore = window.localStorage, now = Date.now()): string {
  const unasked = "not requested by the page (first start, or restarted by the device)";
  try {
    const raw = storage.getItem(REASON_KEY);
    storage.removeItem(REASON_KEY);
    if (!raw) return unasked;
    const saved = JSON.parse(raw) as { reason?: unknown; at?: unknown };
    if (typeof saved.reason !== "string" || typeof saved.at !== "number" || now - saved.at > REASON_MAX_AGE_MS) return unasked;
    return saved.reason;
  } catch {
    return unasked;
  }
}

/** A screen file from an older site version is gone: the page is about to restart on the new one. */
export function isMissingScreenFile(message: string): boolean {
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message);
}

let updating = false;
const subs = new Set<() => void>();
export function setUpdatingVersion(value: boolean) {
  if (updating === value) return;
  updating = value;
  subs.forEach((l) => l());
}
/** True while the page restarts onto a newer site version. */
export function useUpdatingVersion() {
  return useSyncExternalStore((l) => { subs.add(l); return () => subs.delete(l); }, () => updating, () => false);
}
