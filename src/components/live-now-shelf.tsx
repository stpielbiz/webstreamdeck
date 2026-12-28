import { useDirectPlayback } from "@/lib/use-direct-playback";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Radio } from "lucide-react";
import { getLiveNow } from "@/lib/game-broadcasts.functions";
import { getItems } from "@/lib/iptv.functions";
import { suggestChannels } from "@/lib/channel-suggest";
import { nowOnChannels, type GuideLike, type LiveGame } from "@/lib/live-now";
import { guideKey } from "@/lib/library-sync";
import { useFavorites } from "@/lib/library-hooks";
import { useRecentChannels } from "@/lib/recent-channels";
import { useSportsLeagues, TeamLogos } from "@/components/sports-schedule";
import type { CatalogItem } from "@/lib/iptv-types";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Home "Live on TV": live/soon games plus what's on now on favourite and recent channels. */
export function LiveNowShelf({ playlistId }: { playlistId: string }) {
  const navigate = useNavigate();
  const direct = useDirectPlayback(playlistId);
  const queryClient = useQueryClient();
  const fetchLive = useServerFn(getLiveNow);
  const fetchItems = useServerFn(getItems);
  const preferred = useSportsLeagues().map((l) => l.key);
  const games = useQuery({
    queryKey: ["live-now", [...preferred].sort().join(",")],
    queryFn: () => fetchLive({ data: { preferred } }),
    staleTime: 3 * 60_000,
    gcTime: 24 * 60 * 60_000,
    refetchInterval: 3 * 60_000,
    retry: false,
  });
  const { data: favorites } = useFavorites();
  const recents = useRecentChannels(playlistId).rows;
  const guide = queryClient.getQueryData<GuideLike>(guideKey(playlistId));
  const shows = useMemo(() => {
    const names = new Map<string, { title: string; logo: string | null }>();
    for (const f of favorites ?? []) if (f.playlistId === playlistId && f.itemKind === "live") names.set(f.itemId, { title: f.title, logo: f.logoUrl ?? null });
    for (const r of recents) if (!names.has(r.itemId)) names.set(r.itemId, { title: r.title, logo: r.logoUrl ?? null });
    return nowOnChannels(guide, [...names.keys()], Date.now()).map((s) => ({ ...s, channel: names.get(s.channelId)! }));
  }, [favorites, recents, guide, playlistId]);
  const [picking, setPicking] = useState<{ game: LiveGame; picks: CatalogItem[] } | null>(null);

  const play = (id: string) => {
    // Close the picker first so its focus trap is gone before Live TV opens.
    setPicking(null);
    if (direct.playLive({ id, name: shows.find((s) => s.channelId === id)?.channel.title ?? "Live TV", image: null, categoryId: null })) return;
    requestAnimationFrame(() => void navigate({ to: "/tv/live", search: { channel: id, from: "home" } }));
  };
  const openGame = async (game: LiveGame) => {
    // Channel matching runs only now, never while Home loads.
    const channels = await queryClient.ensureQueryData({
      queryKey: ["tv-live-items", playlistId, ""],
      queryFn: () => fetchItems({ data: { playlistId, kind: "live" } }),
      staleTime: Infinity,
    });
    const picks = suggestChannels({ matchup: game.matchup, startsAt: game.startsAt, league: game.league, teams: game.teams, broadcasts: game.broadcasts }, channels as CatalogItem[]);
    if (picks.length === 1 && picks[0]) play(picks[0].id);
    else setPicking({ game, picks });
  };

  const sports = games.data ?? [];
  if (sports.length + shows.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 font-display text-lg font-semibold"><Radio className="size-4 text-primary" /> Live on TV</h3>
      <div data-remote-row className="scrollbar-thin flex gap-3 overflow-x-auto overflow-y-hidden p-1 pb-3">
        {sports.map((g, i) => (
          <button key={g.id} type="button" data-tv-focus data-zone-edge-left={i === 0 ? "true" : undefined} onClick={() => void openGame(g)}
            className="w-56 shrink-0 rounded border border-border bg-card p-2 text-left outline-none transition focus:scale-[1.025] focus:ring-2 focus:ring-primary motion-reduce:transform-none">
            <span className="flex items-center gap-2"><TeamLogos logos={g.logos} /><span className="text-[11px] font-semibold text-primary">{g.state === "in" ? "LIVE" : `Starts ${time(g.startsAt)}`}</span></span>
            <span className="mt-1 block truncate text-xs font-semibold">{g.matchup}</span>
            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{g.league}{g.detail ? ` · ${g.detail}` : ""} · (beta)</span>
          </button>
        ))}
        {shows.map((s, i) => (
          <button key={s.channelId} type="button" data-tv-focus data-zone-edge-left={sports.length === 0 && i === 0 ? "true" : undefined} onClick={() => play(s.channelId)}
            className="w-56 shrink-0 rounded border border-border bg-card p-2 text-left outline-none transition focus:scale-[1.025] focus:ring-2 focus:ring-primary motion-reduce:transform-none">
            <span className="flex items-center gap-2">
              {s.channel.logo && <img src={s.channel.logo} alt="" loading="lazy" className="size-6 object-contain" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />}
              <span className="text-[11px] font-semibold text-primary">On now · until {time(new Date(s.end).toISOString())}</span>
            </span>
            <span className="mt-1 block truncate text-xs font-semibold">{s.title}</span>
            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{s.channel.title}</span>
          </button>
        ))}
      </div>
      <Dialog open={!!picking} onOpenChange={(open) => { if (!open) setPicking(null); }}>
        <DialogContent className="max-w-md">
          <DialogTitle className="truncate">{picking?.game.matchup}</DialogTitle>
          <DialogDescription>Channels that may show this game (beta).</DialogDescription>
          {picking && picking.picks.length > 0 ? (
            <div className="mt-2 grid max-h-[50vh] gap-1.5 overflow-y-auto p-1">
              {picking.picks.map((item) => (
                <button key={item.id} type="button" data-tv-focus onClick={() => play(item.id)} className="truncate rounded bg-secondary px-3 py-2 text-left text-sm font-medium outline-none focus:ring-2 focus:ring-primary">{item.name}</button>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">Not found in your playlist.</p>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
