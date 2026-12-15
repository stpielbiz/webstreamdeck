export type AutomaticLibraryScope = "live" | "movie" | "series" | null;

/**
 * Automatic provider downloads belong to the TV screen that uses them.
 * Home, playback and website screens reuse saved data or fetch their own
 * specific queries; they never trigger a whole-library background download.
 */
export function automaticLibraryScope(pathname: string): AutomaticLibraryScope {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/tv/live" || path === "/tv/guide") return "live";
  if (path === "/tv/movies") return "movie";
  if (path === "/tv/series") return "series";
  return null;
}

/** Provider families a sync may download; manual updates explicitly opt into both title types. */
export function libraryDownloads(scope: AutomaticLibraryScope, manual: "titles" | "all" | null = null) {
  const forced = manual !== null;
  return {
    live: manual === "all" || (!forced && scope === "live"),
    movie: forced || scope === "movie",
    series: forced || scope === "series",
  };
}
