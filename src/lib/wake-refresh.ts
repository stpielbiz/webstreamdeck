import { useEffect, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { debugLog } from "@/lib/debug-log";

/** Only Home's small data refreshes on wake; catalogues and sports keep their own schedules. */
const HOME_KEYS = ["account-access", "user-settings", "recent-channels", "live-now", "playlists"];

/** Away at least this long counts as "coming back" (overnight, hours). */
export const WAKE_AFTER_MS = 30 * 60_000;

/** Where a wake should land: TV screens go to TV Home, others to the dashboard; short absences stay put. */
export function wakeTarget(awayMs: number, pathname: string): "/tv" | "/dashboard" | null {
  if (awayMs < WAKE_AFTER_MS) return null;
  if (pathname.startsWith("/tv")) return "/tv";
  if (pathname === "/") return null;
  return "/dashboard";
}

declare global { interface Window { __streamDeckWokeAfter?: ((ms: number) => void) | undefined } }

/** Brings the user back to Home after a long absence and refreshes in place — never reloads the page. */
export function useWakeRefresh(queryClient: QueryClient, goHome: (to: "/tv" | "/dashboard") => void) {
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let hiddenAt = 0;
    let busy = false;
    const wake = async (awayMs: number) => {
      if (busy) return;
      const path = window.location.pathname;
      if (awayMs < WAKE_AFTER_MS) return;
      busy = true;
      const started = performance.now();
      debugLog("wake", `Woke after ${Math.round(awayMs / 60_000)} min on ${path}`);
      setRefreshing(true);
      const target = wakeTarget(awayMs, path);
      if (target && target !== path && `${target}/` !== path) goHome(target);
      debugLog("wake", `Home shown in ${Math.round(performance.now() - started)} ms`);
      try { await Promise.all(HOME_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key], refetchType: "active" }))); } catch { /* offline: keep saved data */ }
      debugLog("wake", `Home data ready in ${Math.round(performance.now() - started)} ms`);
      setRefreshing(false);
      busy = false;
    };
    window.__streamDeckWokeAfter = (ms) => { hiddenAt = 0; void wake(ms); };
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt) { const away = Date.now() - hiddenAt; hiddenAt = 0; void wake(away); }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); window.__streamDeckWokeAfter = undefined; };
  }, [queryClient, goHome]);
  return refreshing;
}
