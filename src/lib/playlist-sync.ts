import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { mediaMatchKey as normTitle } from "@/lib/title-variants";
import type { ProgressRow } from "./iptv.functions";
import type { CatalogItem } from "./iptv-types";
import { getSettings, saveSettings, type UserSettings } from "./settings.functions";

export function useSettings() {
  const fetchSettings = useServerFn(getSettings);
  return useQuery<UserSettings>({ queryKey: ["user-settings"], queryFn: () => fetchSettings(), staleTime: 5 * 60_000 });
}

export function useSaveSettings() {
  const client = useQueryClient();
  const save = useServerFn(saveSettings);
  return useMutation({
    mutationFn: (input: UserSettings) => save({ data: input }),
    onSuccess: (data) => {
      client.setQueryData(["user-settings"], data);
      void client.invalidateQueries({ queryKey: ["progress"] });
    },
  });
}

export function useSyncPlaylists() {
  return useSettings().data?.syncPlaylists ?? false;
}

export function useBackgroundUpdates() {
  return useSettings().data?.backgroundUpdates ?? true;
}

export function useTvScreenSize() {
  return useSettings().data?.screenSize ?? "large";
}

/** Show name of an episode progress title ("Show — S1E2 …" → "Show"). */
const showName = (title: string) => title.replace(/\s+[—-]\s+S\d+.*$/i, "");

/** Newest saved row first (ISO timestamps sort as text). */
const newestFirst = (a: ProgressRow, b: ProgressRow) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * Resume point for a title: the most recently saved matching row. With
 * playlist sync on, the same title on any playlist counts, so an older stop
 * on this playlist never beats a newer one watched elsewhere.
 */
export function findResume(
  rows: ProgressRow[] | undefined,
  activeId: string | null,
  target: { itemId: string; title?: string | null | undefined; season?: number | null | undefined; episode?: number | null | undefined },
  sync: boolean,
): ProgressRow | undefined {
  const key = sync && target.title ? normTitle(target.title) : "";
  return (rows ?? [])
    .filter((row) =>
      (row.playlistId === activeId && row.itemId === target.itemId)
      || (!!key
        && !row.external
        && normTitle(row.title) === key
        && (target.season == null || row.season === target.season)
        && (target.episode == null || row.episode === target.episode)),
    )
    .sort(newestFirst)[0];
}

/**
 * Continue-watching rows for the active playlist, one per movie or show,
 * keeping the most recently watched copy. With sync on, rows from other
 * playlists are remapped to the same title in the active playlist and
 * dropped when that playlist doesn't carry it.
 */
export function syncedResumeRows(
  rows: ProgressRow[] | undefined,
  activeId: string | null,
  sync: boolean,
  movies: CatalogItem[] | undefined,
  shows: CatalogItem[] | undefined,
): ProgressRow[] {
  const own = (rows ?? []).filter((row) => row.playlistId === activeId);
  if (!sync) return own;
  const movieIndex = new Map((movies ?? []).map((item) => [normTitle(item.name), item.id]));
  const showIndex = new Map((shows ?? []).map((item) => [normTitle(item.name), item.id]));
  const keyOf = (row: ProgressRow) => (row.itemKind === "episode" ? `s:${normTitle(showName(row.title))}` : `m:${normTitle(row.title)}`);
  const ownByKey = new Map<string, ProgressRow>();
  for (const row of own) if (!ownByKey.has(keyOf(row))) ownByKey.set(keyOf(row), row);
  const seen = new Set<string>();
  const out: ProgressRow[] = [];
  for (const row of [...(rows ?? [])].sort(newestFirst)) {
    if (row.playlistId !== activeId && row.external) continue;
    const key = keyOf(row);
    if (seen.has(key)) continue;
    if (row.playlistId === activeId) {
      seen.add(key);
      out.push(row);
      continue;
    }
    const mine = ownByKey.get(key);
    if (row.itemKind === "movie") {
      const id = mine?.itemId ?? movieIndex.get(normTitle(row.title));
      if (!id) continue;
      seen.add(key);
      out.push({ ...row, playlistId: activeId ?? row.playlistId, itemId: id });
    } else if (row.itemKind === "episode") {
      const id = mine?.seriesId ?? showIndex.get(normTitle(showName(row.title)));
      if (!id) continue;
      seen.add(key);
      out.push({ ...row, playlistId: activeId ?? row.playlistId, seriesId: id });
    }
  }
  return out.sort(newestFirst);
}
