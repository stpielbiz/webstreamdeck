import type { QueryClient } from "@tanstack/react-query";
import type { Programme, NowNext } from "./iptv-types";

export const GUIDE_TTL = 4 * 60 * 60_000;
export const GUIDE_RETRY_MS = 30 * 60_000;
export const GUIDE_RETENTION_MS = 12 * 60 * 60_000;
export const guideCacheOptions = { staleTime: Infinity, gcTime: GUIDE_RETENTION_MS, structuralSharing: false } as const;
export type GuideStore = Record<string, { p: Programme[]; at: number }>;
export type WebGuideStore = { rows: NowNext[]; at: number };
export const guideKey = (playlistId: string | null) => ["device-guide", playlistId] as const;

export function configureGuideCache(client: QueryClient) {
  client.setQueryDefaults(["device-guide"], guideCacheOptions);
  client.setQueryDefaults(["web-guide"], { staleTime: GUIDE_TTL, gcTime: GUIDE_RETENTION_MS });
}

/** Restoring a saved result must not restart its freshness clock. */
export function webGuideFreshFor(saved: WebGuideStore | undefined, now = Date.now(), updatedAt = now): number {
  if (!saved) return 0;
  const usable = saved.rows.some((row) => [row.now, row.next].some((p) => p && Date.parse(p.end ?? "") > now));
  return Math.max(0, saved.at + (usable ? GUIDE_TTL : GUIDE_RETRY_MS) - updatedAt);
}

export function mergeNowNext(old: NowNext[] | undefined, result: NowNext[], now = Date.now()): NowNext[] {
  const map = new Map((old ?? []).map((row) => [row.channelId, row]));
  for (const row of result) {
    const previous = map.get(row.channelId);
    const usable = [previous?.now, previous?.next].some((p) => p && Date.parse(p.end ?? "") > now);
    if (row.now || row.next || !usable) map.set(row.channelId, row);
  }
  return Array.from(map.values());
}

export function needsGuide(saved: GuideStore[string] | undefined, now = Date.now()): boolean {
  if (!saved) return true;
  const usable = saved.p.some((p) => Date.parse(p.end ?? "") > now);
  return now - saved.at >= (usable ? GUIDE_TTL : GUIDE_RETRY_MS);
}

/** An empty/failed provider response must not erase usable saved listings. */
export function mergeGuideEntries(old: GuideStore | undefined, entries: { channelId: string; programmes: Programme[] }[], now = Date.now()): GuideStore {
  const next: GuideStore = {};
  for (const [id, value] of Object.entries(old ?? {})) {
    next[id] = { at: value.at, p: value.p.filter((p) => Date.parse(p.end ?? "") > now) };
  }
  for (const entry of entries) {
    const usable = entry.programmes.filter((p) => Date.parse(p.end ?? "") > now);
    next[entry.channelId] = { p: usable.length ? usable : (next[entry.channelId]?.p ?? []), at: now };
  }
  return next;
}

/** Restoration never overwrites data that arrived while storage was being read. */
export async function restoreGuideData(client: QueryClient, playlistId: string, read: () => Promise<{ data: GuideStore; at: number } | undefined>): Promise<GuideStore> {
  const key = guideKey(playlistId);
  const current = client.getQueryData<GuideStore>(key);
  if (current && Object.keys(current).length) return current;
  const saved = await read();
  const latest = client.getQueryData<GuideStore>(key);
  if (latest && Object.keys(latest).length) return latest;
  if (saved && Object.keys(saved.data).length) {
    client.setQueryData(key, saved.data, { updatedAt: saved.at });
    return saved.data;
  }
  return latest ?? {};
}