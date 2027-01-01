import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { hasNativePlayer, sendRecentChannels } from "./external-player";
import { launchNativeSession, activeSession, recoverNativeSession } from "./native-playback";
import { useGetMovie, useGetSeries, useGetPlayback } from "./device-provider";
import { useSaveProgress } from "./library-hooks";
import { useTouchRecent } from "./recent-channels";
import type { RecentChannel } from "./recent-channels.functions";
import type { CatalogItem } from "./iptv-types";
import type { ProgressRow } from "./iptv.functions";
import { selectResumeEpisode } from "./resume-episode";
import { nextEpisode } from "./next-episode";
import { findResume, useSyncPlaylists } from "./playlist-sync";
import { SAVED_DETAILS_TTL } from "./device-cache";
import { moveRecentFirst, switchTargets } from "./recent-order";

/** Resolves only the selected stream; it never downloads a catalogue. */
export function useDirectPlayback(playlistId: string | null) {
  const client = useQueryClient();
  const getPlayback = useGetPlayback();
  const getMovie = useGetMovie();
  const getSeries = useGetSeries();
  const save = useSaveProgress();
  const touch = useTouchRecent();
  const sync = useSyncPlaylists();
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const run = useCallback((prepare: (trigger: HTMLElement | null, started: () => void) => Promise<void>) => {
    if (!hasNativePlayer()) return false;
    recoverNativeSession();
    if (!playlistId || pending.current || activeSession) {
      toast.info("Playback is already starting or open. Please wait a moment.");
      return true;
    }
    pending.current = true;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const notice = toast.loading("Starting playback…");
    let finished = false;
    const started = () => {
      if (finished) return;
      finished = true;
      pending.current = false;
      toast.dismiss(notice);
    };
    void prepare(trigger, started).catch(() => toast.error("Couldn't start this stream. Please try again.")).finally(started);
    return true;
  }, [playlistId]);

  const playLive = useCallback((item: CatalogItem, onStop?: () => void) => run(async (trigger, started) => {
    const result = await getPlayback({ data: { playlistId: playlistId!, kind: "live", itemId: item.id } });
    if (!mounted.current) return;
    const rows = (client.getQueryData<RecentChannel[]>(["recent-channels"]) ?? []).filter((r) => r.playlistId === playlistId && r.itemId !== item.id).slice(0, 9);
    let links: Array<{ itemId: string; title: string; url: string }> = [{ itemId: item.id, title: item.name, url: result.directUrl ?? result.url }];
    let current = item.id;
    // The bar offers other channels only: picking the one on screen would restart its stream.
    const publish = () => sendRecentChannels(switchTargets(links, current));
    if (!launchNativeSession({ url: result.directUrl ?? result.url, title: item.name, live: true, startPosition: 0, onStop,
      onChannelSwitched: (title) => {
        const row = links.find((r) => r.title === title);
        if (row) {
          links = moveRecentFirst(links, row);
          current = row.itemId;
          publish();
          touch(playlistId, { id: row.itemId, name: row.title, image: null, categoryId: null });
        }
      },
    }, trigger)) return;
    // The selected channel is ready; recent-channel preparation must not hold the notice or another launch.
    started();
    touch(playlistId, item);
    publish();
    const session = activeSession;
    void (async () => {
      // Resolve the small recents list after launch, not before the selected channel starts.
      for (const row of rows) {
        if (activeSession !== session) break;
        try {
          const link = await getPlayback({ data: { playlistId: playlistId!, kind: "live", itemId: row.itemId } });
          if (activeSession !== session) break;
          links.push({ itemId: row.itemId, title: row.title, url: link.directUrl ?? link.url });
          publish();
        } catch { /* Skip a recent channel whose link cannot be resolved. */ }
      }
    })();
  }), [run, getPlayback, playlistId, client, touch]);

  const playResume = useCallback((row: ProgressRow & { upNext?: boolean }) => run(async (trigger, started) => {
    const progress = client.getQueryData<ProgressRow[]>(["progress"]);
    if (row.itemKind === "episode" && row.seriesId) {
      const show = await client.ensureQueryData({ queryKey: ["series", playlistId, row.seriesId], queryFn: () => getSeries({ data: { playlistId: playlistId!, id: row.seriesId! } }), staleTime: SAVED_DETAILS_TTL });
      const found = selectResumeEpisode(show.seasons, { itemId: row.itemId, season: row.season ?? undefined, episode: row.episode ?? undefined });
      const target = row.upNext && found ? nextEpisode(show.seasons, found.episode) : found;
      if (!target) throw new Error("Episode unavailable");
      const start = async (episode: typeof target.episode, first: boolean): Promise<void> => {
        const link = await getPlayback({ data: { playlistId: playlistId!, kind: "episode", itemId: episode.id, ext: episode.ext } });
        if (!mounted.current) return;
        const saved = findResume(progress, playlistId, { itemId: episode.id, title: episode.title, season: episode.season, episode: episode.episode }, sync);
        const position = first && !row.upNext ? row.positionSeconds : saved && !saved.completed ? saved.positionSeconds : 0;
        if (launchNativeSession({ url: link.directUrl ?? link.url, title: episode.title, live: false, startPosition: position,
          hasNext: !!nextEpisode(show.seasons, episode),
          onProgress: (p, d) => { void save({ playlistId: playlistId!, itemKind: "episode", itemId: episode.id, seriesId: row.seriesId, season: episode.season, episode: episode.episode, title: episode.title, posterUrl: episode.image ?? show.image, positionSeconds: p, durationSeconds: d ?? episode.durationSeconds }); },
          onEnded: () => {
            const next = nextEpisode(show.seasons, episode);
            if (next) void start(next.episode, false).catch(() => toast.error("Couldn't start the next episode."));
            else trigger?.focus({ preventScroll: true });
          },
        }, trigger)) started();
      };
      await start(target.episode, true);
    } else {
      const movie = await client.ensureQueryData({ queryKey: ["movie", playlistId, row.itemId], queryFn: () => getMovie({ data: { playlistId: playlistId!, id: row.itemId } }), staleTime: SAVED_DETAILS_TTL });
      const link = await getPlayback({ data: { playlistId: playlistId!, kind: "movie", itemId: row.itemId, ext: movie.ext } });
      if (!mounted.current) return;
      if (launchNativeSession({ url: link.directUrl ?? link.url, title: movie.name, live: false, startPosition: row.completed ? 0 : row.positionSeconds,
        onProgress: (p, d) => { void save({ playlistId: playlistId!, itemKind: "movie", itemId: row.itemId, title: movie.name, posterUrl: movie.image, positionSeconds: p, durationSeconds: d ?? movie.durationSeconds }); },
      }, trigger)) started();
    }
  }), [run, client, playlistId, getSeries, getMovie, getPlayback, save, sync]);
  return { playLive, playResume };
}
