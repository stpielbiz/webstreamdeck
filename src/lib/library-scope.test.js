import { describe, expect, test } from "bun:test";
import { automaticLibraryScope, libraryDownloads } from "./library-scope";

describe("screen-specific library loading", () => {
  test("Live TV loads only live channels and guide data", () => {
    expect(automaticLibraryScope("/tv/live")).toBe("live");
    expect(automaticLibraryScope("/tv/guide")).toBe("live");
  });

  test("Movies and Shows each load only their own catalogue", () => {
    expect(automaticLibraryScope("/tv/movies")).toBe("movie");
    expect(automaticLibraryScope("/tv/series")).toBe("series");
  });

  test("Home, playback and other screens do not start a catalogue download", () => {
    for (const path of ["/tv", "/dashboard", "/tv/watch/movie/123", "/tv/watch/series/456", "/settings", "/live", "/movies"]) {
      expect(automaticLibraryScope(path)).toBeNull();
    }
  });

  test("trailing slashes do not change the loading scope", () => {
    expect(automaticLibraryScope("/tv/movies/")).toBe("movie");
  });

  test("Live TV never downloads movies or shows", () => {
    expect(libraryDownloads("live")).toEqual({ live: true, movie: false, series: false });
  });

  test("each title screen downloads only its own type", () => {
    expect(libraryDownloads("movie")).toEqual({ live: false, movie: true, series: false });
    expect(libraryDownloads("series")).toEqual({ live: false, movie: false, series: true });
  });

  test("Home and playback do not download any provider catalogue", () => {
    expect(libraryDownloads(null)).toEqual({ live: false, movie: false, series: false });
  });

  test("manual updates retain their explicit titles-only or full scope", () => {
    expect(libraryDownloads(null, "titles")).toEqual({ live: false, movie: true, series: true });
    expect(libraryDownloads("movie", "all")).toEqual({ live: true, movie: true, series: true });
  });
});
