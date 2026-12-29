import { useDirectPlayback } from "@/lib/use-direct-playback";
import { SAVED_DETAILS_TTL } from "@/lib/device-cache";
import { useGetItems } from "@/lib/device-provider";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Play, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { TitleDetailsDialog } from "@/components/title-details-dialog";
import { GameSuggestionCard } from "@/components/game-suggestion";

import { usePlaylists } from "@/components/playlist-context";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/search-field";
import { getItems } from "@/lib/iptv.functions";
import type { CatalogItem } from "@/lib/iptv-types";
import { isFavorite, useFavorites, useToggleFavorite } from "@/lib/library-hooks";
import { cn } from "@/lib/utils";
import { useAppSearchFocus } from "@/lib/app-search";
import { groupCatalogItems, type TitleGroup } from "@/lib/title-variants";
import { resolveFranchise } from "@/lib/franchise.functions";
import { searchTitlesByCast } from "@/lib/metadata.functions";
import { castHitIndex, matchesCastHit, orderSearchMatches } from "@/lib/cast-match";
import { FranchiseCard, FranchiseList, useFranchiseMatches } from "@/components/franchise-list";

/** Every match up to this many is kept; only the first PAGE are drawn until "Show all". */
const LIMIT = 100;
const PAGE = 30;
const STORAGE_KEY = "streamdeck-home-search";
type Kind = "live" | "movie" | "series";

/** Home-page search across shows, movies and channels of the active playlist, shown as a list. */
export function GlobalSearch() {
  const navigate = useNavigate();
  const { activeId } = usePlaylists();
  const direct = useDirectPlayback(activeId);
  const fetchItems = useGetItems();
  const favorites = useFavorites();
  const toggleFavorite = useToggleFavorite();
  const [search, setSearchState] = useState("");
  const [searchActive, setSearchActive] = useState(false);
  const [openGroup, setOpenGroup] = useState<{ kind: "movie" | "series"; group: TitleGroup } | null>(null);
  const setSearch = (value: string) => {
    setSearchActive(true);
    setSearchState(value);
    try { sessionStorage.setItem(STORAGE_KEY, value); } catch { /* ignore */ }
  };
  useEffect(() => {
    try { const saved = sessionStorage.getItem(STORAGE_KEY); if (saved) setSearchState(saved); } catch { /* ignore */ }
  }, []);
  useAppSearchFocus("global-search");
  const query = search.trim().toLowerCase();
  // Restoring an old search must not rebuild/filter the whole library on Home.
  // Results become active only when the person actually enters the search field.
  const enabled = !!activeId && searchActive && query.length > 0;
  const opts = (kind: Kind, key: string) => ({
    queryKey: [key, activeId, kind],
    queryFn: () => fetchItems({ data: { playlistId: activeId ?? "", kind } }),
    enabled,
    staleTime: SAVED_DETAILS_TTL,
    gcTime: SAVED_DETAILS_TTL,
  });
  // Same saved list Live TV and the library sync use — one copy of every channel, not two.
  const live = useQuery({
    queryKey: ["tv-live-items", activeId, ""],
    queryFn: () => fetchItems({ data: { playlistId: activeId ?? "", kind: "live" } }),
    enabled,
    staleTime: Infinity,
    gcTime: SAVED_DETAILS_TTL,
  });
  const movies = useQuery(opts("movie", "system-catalogue"));
  const shows = useQuery(opts("series", "system-catalogue"));
  const client = useQueryClient();
  const castSearch = useServerFn(searchTitlesByCast);
  // Ask the shared details store for actor matches, so search works even
  // before this device has downloaded every title's details.
  const castHits = useQuery({
    queryKey: ["cast-search", query],
    queryFn: () => castSearch({ data: { query } }),
    enabled: enabled && query.length >= 3,
    staleTime: 30 * 60_000,
  });
  // A failed actor lookup must not pass unnoticed: results would silently be incomplete.
  useEffect(() => {
    if (castHits.error) console.warn(`[search] Actor lookup failed for "${query}": ${castHits.error.message}`);
  }, [castHits.error, query]);
  const castFor = (kind: "movie" | "series") => {
    const out: Record<string, string[]> = {};
    for (const [, data] of client.getQueriesData<Record<string, { cast?: string[] }>>({ queryKey: ["cached-title-metadata", activeId, kind] })) {
      for (const [name, meta] of Object.entries(data ?? {})) if (meta?.cast?.length) out[name] = meta.cast;
    }
    return out;
  };
  const hits = useMemo(() => ({ movie: castHitIndex(castHits.data?.movie), series: castHitIndex(castHits.data?.series) }), [castHits.data]);
  const match = (kind: Kind, items?: CatalogItem[], cast?: Record<string, string[]>, grouped = false) => orderSearchMatches(
    grouped ? groupCatalogItems(items ?? []) : (items ?? []).map((item): TitleGroup => ({ key: item.id, item, variants: [], title: item.name, year: item.year ?? null })),
    (group) => group.title.toLowerCase().includes(query) || group.variants.some((variant) => variant.item.name.toLowerCase().includes(query)),
    (group) => query.length >= 3 && kind !== "live" && (
      (cast?.[group.item.name] ?? []).some((actor) => actor.toLowerCase().includes(query))
      || matchesCastHit(group.item.name, hits[kind])
      || group.variants.some((variant) => matchesCastHit(variant.item.name, hits[kind]))
    ),
    LIMIT,
  );
  const [showAll, setShowAll] = useState<Kind | null>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => setShowAll(null), [query]);

  const focusFirstResult = () => {
    const first = root.current?.querySelector<HTMLElement>('[data-focus-key="global-result-first"]')
      ?? root.current?.querySelector<HTMLElement>('[data-search-result-row] [data-search-col="title"]');
    if (!first) return false;
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: "nearest" });
    return true;
  };

  // Search results are a small grid: title → Play/Open → favourite. Vertical
  // movement stays in that column instead of letting spatial navigation jump
  // over the list or into another Home shelf.
  const moveResultFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const current = target?.closest<HTMLElement>('[data-search-col]');
    const row = current?.closest<HTMLElement>('[data-search-result-row]');
    if (!current || !row) return;
    const rows = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-search-result-row]') ?? [])
      .filter((entry) => entry.offsetParent !== null);
    const index = rows.indexOf(row);
    if (index < 0) return;
    if (event.key === "ArrowUp" && index === 0) {
      event.preventDefault();
      event.stopPropagation();
      root.current?.querySelector<HTMLInputElement>('[data-focus-key="global-search"]')?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const next = rows[index + (event.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      const column = current.dataset['searchCol'] ?? "title";
      const destination = next.querySelector<HTMLElement>(`[data-search-col="${column}"]`)
        ?? next.querySelector<HTMLElement>('[data-search-col="title"]');
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const columns = ["title", "action", "favorite"];
    const column = current.dataset['searchCol'] ?? "title";
    const nextColumn = columns[columns.indexOf(column) + (event.key === "ArrowRight" ? 1 : -1)];
    if (!nextColumn) return;
    const destination = row.querySelector<HTMLElement>(`[data-search-col="${nextColumn}"]`);
    if (!destination) return;
    event.preventDefault();
    event.stopPropagation();
    destination.focus({ preventScroll: true });
  };

  const groups = useMemo(() => !enabled ? [
    { kind: "series" as const, title: "Shows", items: [] as TitleGroup[], loading: false },
    { kind: "movie" as const, title: "Movies", items: [] as TitleGroup[], loading: false },
    { kind: "live" as const, title: "Channels", items: [] as TitleGroup[], loading: false },
  ] : [
    { kind: "series" as const, title: "Shows", items: match("series", shows.data, castFor("series"), true), loading: shows.isFetching },
    { kind: "movie" as const, title: "Movies", items: match("movie", movies.data, castFor("movie"), true), loading: movies.isFetching },
    { kind: "live" as const, title: "Channels", items: match("live", live.data), loading: live.isFetching },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [enabled, query, live.data, movies.data, shows.data, live.isFetching, movies.isFetching, shows.isFetching, castHits.data]);

  const open = (kind: Kind, group: TitleGroup) => {
    if (kind === "live") { if (!direct.playLive(group.item)) void navigate({ to: "/tv/live", search: { channel: group.item.id, from: "home" } }); }
    else setOpenGroup({ kind, group });
  };
  // Franchise of the best movie/show match, resolved after typing settles.
  const topMatch = groups.slice(0, 2).map((g) => ({ kind: g.kind, first: g.items[0] }))
    .find((g) => g.first && g.first.title.toLowerCase().startsWith(query)) ?? groups.slice(0, 2).map((g) => ({ kind: g.kind, first: g.items[0] })).find((g) => g.first);
  const [settled, setSettled] = useState<{ title: string; kind: "movie" | "series" } | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(query.length >= 3 && topMatch?.first ? { title: topMatch.first.title, kind: topMatch.kind as "movie" | "series" } : null), 700);
    return () => window.clearTimeout(t);
  }, [query, topMatch?.first?.title, topMatch?.kind]);
  const lookup = useServerFn(resolveFranchise);
  const franchise = useQuery({
    queryKey: ["franchise", settled?.title, settled?.kind],
    queryFn: () => {
      if (!settled) return null;
      return lookup({ data: settled });
    },
    enabled: !!settled,
    staleTime: Infinity,
  });
  const [franchiseOpen, setFranchiseOpen] = useState(false);
  const franchiseMatches = useFranchiseMatches(franchise.data, movies.data, shows.data);
  const owned = franchiseMatches.filter((m) => m.group).length;
  const showFranchise = enabled && !!franchise.data && owned > 0;
  const firstResult = showFranchise ? undefined : groups.find((group) => group.items.length > 0);
  const backToSearch = () => document.querySelector<HTMLElement>('[data-focus-key="global-search"]')?.focus();

  return (
    <section ref={root} className="space-y-3">
      <div data-remote-row className="flex max-w-2xl items-center gap-2">
        <SearchField
          containerClassName="min-w-0 flex-1"
          data-tv-focus data-app-search="true" data-focus-key="global-search" data-zone-entry="true"
          value={search} onValueChange={setSearch}
          onFocus={() => setSearchActive(true)}
          onClearKeyDown={(event) => {
            if (event.key === "ArrowDown" && focusFirstResult()) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && focusFirstResult()) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          placeholder="Search shows, movies and channels" className="h-9"
        />
      </div>
      {enabled && (
        <div className="max-w-3xl space-y-4" onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); backToSearch(); return; }
          moveResultFocus(event);
        }}>
          <GameSuggestionCard query={search} channels={live.data} onPlay={(item) => { if (!direct.playLive(item)) void navigate({ to: "/tv/live", search: { channel: item.id, from: "home" } }); }} />
          {showFranchise && franchise.data && <FranchiseCard franchise={franchise.data} owned={owned} onOpen={() => setFranchiseOpen(true)} />}
          {groups.map((group) => (
            <div key={group.kind}>
              <h3 className="mb-1 font-display text-sm font-semibold text-primary">{group.title} <span className="text-xs font-normal text-muted-foreground">· {group.loading && group.items.length === 0 ? "searching…" : group.items.length}</span></h3>
              {group.items.length > 0 ? (
                <ul className="divide-y divide-border rounded border border-border bg-card">
                  {(showAll === group.kind ? group.items : group.items.slice(0, PAGE)).map((titleGroup, index) => {
                    const item = titleGroup.item;
                    const favouriteVariant = titleGroup.variants.find((variant) => isFavorite(favorites.data, activeId, group.kind, variant.item.id));
                    const fav = !!favouriteVariant || isFavorite(favorites.data, activeId, group.kind, item.id);
                    const detail = group.kind === "live" ? (item.number ? `Ch ${item.number}` : "") : titleGroup.year ?? "";
                    return (
                      <li key={item.id} data-remote-row data-search-result-row className="flex items-center gap-2 px-2 py-1">
                        <button
                          type="button"
                          data-tv-focus
                          data-search-col="title"
                          data-zone-edge-left="true"
                          data-focus-key={group === firstResult && index === 0 ? "global-result-first" : undefined}
                           onClick={() => open(group.kind, titleGroup)}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded px-1 py-1 text-left outline-none focus:bg-secondary focus:ring-2 focus:ring-primary"
                        >
                          <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded bg-muted", group.kind === "live" ? "size-9" : "h-12 w-8")}>
                            {item.image && <img src={item.image} alt="" loading="lazy" className={cn("size-full", group.kind === "live" ? "object-contain p-1" : "object-cover")} onError={(event) => { event.currentTarget.style.display = "none"; }} />}
                          </span>
                          <span className="min-w-0 flex-1">
                             <span className="block truncate text-sm font-semibold">{titleGroup.title}</span>
                            {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
                          </span>
                        </button>
                         <Button type="button" size="sm" variant="secondary" data-tv-focus data-search-col="action" className="h-8 focus:ring-2 focus:ring-primary" onClick={() => open(group.kind, titleGroup)}>
                          <Play className="size-3.5 fill-current" /> {group.kind === "series" ? "Open" : "Play"}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          data-tv-focus
                          data-search-col="favorite"
                          aria-label={fav ? "Remove from favourites" : "Add to favourites"}
                          className="size-8 focus:ring-2 focus:ring-primary"
                           onClick={() => activeId && toggleFavorite.mutate({ playlistId: activeId, itemKind: group.kind, itemId: favouriteVariant?.item.id ?? item.id, title: titleGroup.title, logoUrl: item.image })}
                        >
                          <Star className={cn("size-4", fav && "fill-primary text-primary")} />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : !group.loading ? <p className="text-xs text-muted-foreground">No matches.</p> : null}
              {group.items.length > PAGE && showAll !== group.kind && (
                <div data-remote-row>
                  <Button type="button" size="sm" variant="secondary" data-tv-focus className="mt-2 h-8 focus:ring-2 focus:ring-primary" onClick={() => setShowAll(group.kind)}>
                    Show all {group.items.length} {group.title.toLowerCase()}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <TitleDetailsDialog kind={openGroup?.kind ?? "movie"} id={openGroup?.group.item.id ?? null} name={openGroup?.group.title} image={openGroup?.group.item.image} year={openGroup?.group.year} variants={openGroup?.group.variants} onClose={() => setOpenGroup(null)} />
      <FranchiseList franchise={franchise.data ?? null} movies={movies.data} shows={shows.data} open={franchiseOpen} onClose={() => setFranchiseOpen(false)} />
    </section>
  );
}
