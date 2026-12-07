/** Browser-safe rules for the Home "Live on TV" row. */
import type { ScheduledGame } from "@/lib/sports-leagues";

export const LIVE_NOW_MAX = 8;
export const STARTING_SOON_MS = 45 * 60_000;

export type LiveGame = ScheduledGame & { league: string };

/** Games in progress, then games starting within 45 minutes; picked leagues first. At most 8. */
export function pickLiveGames(games: LiveGame[], now: number, preferred: string[] = [], max = LIVE_NOW_MAX): LiveGame[] {
  const keep = games.filter((g) => g.state === "in" || (g.state === "pre" && Date.parse(g.startsAt) - now <= STARTING_SOON_MS && Date.parse(g.startsAt) > now - 3 * 3600_000));
  const rank = (g: LiveGame) => (g.state === "in" ? 0 : 2) + (preferred.includes(g.league) ? 0 : 1);
  return keep.sort((a, b) => rank(a) - rank(b) || a.startsAt.localeCompare(b.startsAt)).slice(0, max);
}

export type GuideLike = Record<string, { p: { title: string; start: string | null; end: string | null }[] }>;

/** What's on now on the given channels (favourites/recents), from the saved guide. */
export function nowOnChannels(guide: GuideLike | undefined, channelIds: string[], now: number, max = 4): { channelId: string; title: string; end: number }[] {
  const out: { channelId: string; title: string; end: number }[] = [];
  for (const id of channelIds) {
    const p = guide?.[id]?.p.find((x) => Date.parse(x.start ?? "") <= now && Date.parse(x.end ?? "") > now);
    if (p?.title) out.push({ channelId: id, title: p.title, end: Date.parse(p.end ?? "") });
    if (out.length >= max) break;
  }
  return out;
}

export const SCHEDULE_LIVE_MS = 2 * 60_000;
export const SCHEDULE_QUIET_MS = 30 * 60_000;
/** Saved league games refresh quickly only while a game is on or about to start; otherwise rarely. */
export function scheduleRefreshMs(data: Record<string, { state: string; startsAt: string }[]> | undefined, now: number): number {
  for (const games of Object.values(data ?? {})) for (const g of games) {
    if (g.state === "in") return SCHEDULE_LIVE_MS;
    const t = Date.parse(g.startsAt);
    if (g.state === "pre" && t - now <= STARTING_SOON_MS && t - now > -STARTING_SOON_MS) return SCHEDULE_LIVE_MS;
  }
  return SCHEDULE_QUIET_MS;
}
