import { useEffect, useSyncExternalStore } from "react";

let updateReady = false;
const subs = new Set<() => void>();
/** True once a newer site version is published; applied on the next fresh start or "Check for updates". */
export function useUpdateReady() {
  return useSyncExternalStore((l) => { subs.add(l); return () => subs.delete(l); }, () => updateReady, () => false);
}

/** Fingerprint of the deployed site: the script bundles the page loads. */
function fingerprint(html: string) {
  return [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]).sort().join("|");
}


/** Someone is filling in a form — reloading would throw away what they typed. */
export function busyWithForm(doc: Document = document) {
  const active = doc.activeElement as HTMLElement | null;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)) return true;
  return !!doc.querySelector("[data-unsaved-form]");
}

/** Only reload on a home screen: on Fire TV the native player has no <video>
 *  in the page, so returning from a channel looked "idle" and reloaded Live TV. */
export function safeToReloadAt(pathname: string) {
  return ["/", "/tv", "/tv/", "/dashboard"].includes(pathname);
}

/**
 * Detects a newly published website version (e.g. after the Fire TV app wakes
 * from sleep) and only marks it ready — waking never reloads the page.
 */
export function useWebUpdateWatcher() {
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const current = fingerprint(document.documentElement.outerHTML);
    if (!current) return;
    let pending = false;
    const check = async () => {
      try {
        if (!pending) {
          const res = await fetch(`/?v=${Date.now()}`, { cache: "no-store" });
          const next = fingerprint(await res.text());
          if (next && next !== current) { pending = true; updateReady = true; subs.forEach((l) => l()); }
        }
      } catch { /* offline */ }
    };
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const interval = window.setInterval(check, 10 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearInterval(interval);
    };
  }, []);
}
