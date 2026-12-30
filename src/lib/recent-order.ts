import type { CatalogItem } from "./iptv-types";
import type { RecentChannel } from "./recent-channels.functions";

/** Preserve watch order, including channels outside the visible category. */
export function recentItems(items: CatalogItem[], rows: RecentChannel[]): CatalogItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return rows.slice(0, 10).map((row) => byId.get(row.itemId) ?? {
    id: row.itemId, name: row.title, image: row.logoUrl, categoryId: null,
  });
}

export function moveRecentFirst<T extends { itemId: string }>(rows: T[], item: T): T[] {
  return [item, ...rows.filter((row) => row.itemId !== item.itemId)].slice(0, 10);
}

export function recordRecent(rows: RecentChannel[], item: RecentChannel): RecentChannel[] {
  return [
    ...moveRecentFirst(rows.filter((row) => row.playlistId === item.playlistId), item),
    ...rows.filter((row) => row.playlistId !== item.playlistId),
  ];
}

/** Channels the playback bar can switch to: watch order, without the one on screen. */
export function switchTargets<T extends { itemId: string }>(rows: T[], currentId: string): T[] {
  return rows.filter((row) => row.itemId !== currentId);
}
