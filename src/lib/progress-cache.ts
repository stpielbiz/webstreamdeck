import type { QueryClient } from "@tanstack/react-query";
import { isFinished } from "./finished";
import type { ProgressRow } from "./iptv.functions";

export interface ProgressUpdate {
  playlistId: string;
  itemKind: "movie" | "episode";
  itemId: string;
  seriesId?: string | null;
  season?: number | null;
  episode?: number | null;
  title: string;
  posterUrl?: string | null;
  positionSeconds: number;
  durationSeconds?: number | null;
  external?: boolean;
}

function sameTitle(row: ProgressRow, input: ProgressUpdate) {
  return row.playlistId === input.playlistId && row.itemKind === input.itemKind && row.itemId === input.itemId;
}

/** Apply a stop position locally before the network save, so Home never paints the previous position first. */
export function mergeProgress(rows: ProgressRow[] | undefined, input: ProgressUpdate, updatedAt = new Date().toISOString()): ProgressRow[] {
  const existing = (rows ?? []).find((row) => sameTitle(row, input));
  const preserveExternalPosition = input.external === true && input.positionSeconds === 0 && existing !== undefined;
  const next: ProgressRow = {
    playlistId: input.playlistId,
    itemKind: input.itemKind,
    itemId: input.itemId,
    seriesId: input.seriesId ?? null,
    season: input.season ?? null,
    episode: input.episode ?? null,
    title: input.title,
    posterUrl: input.posterUrl ?? existing?.posterUrl ?? null,
    positionSeconds: preserveExternalPosition && existing ? existing.positionSeconds : input.positionSeconds,
    durationSeconds: preserveExternalPosition && existing ? existing.durationSeconds : input.durationSeconds ?? null,
    completed: preserveExternalPosition && existing ? existing.completed : isFinished(input.positionSeconds, input.durationSeconds),
    external: input.external ?? false,
    updatedAt,
  };
  return [next, ...(rows ?? []).filter((row) => !sameTitle(row, input))].slice(0, 60);
}

export function updateProgressCache(client: QueryClient, input: ProgressUpdate) {
  client.setQueryData<ProgressRow[]>(["progress"], (rows) => mergeProgress(rows, input));
}
