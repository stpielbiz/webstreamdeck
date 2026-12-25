import { afterEach, describe, expect, test } from "bun:test";
import { resolveTitles } from "./metadata.server";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

function savedStore() {
  const rows = new Map();
  const writes = [];
  return {
    writes,
    client: {
      from: () => ({
        select: () => ({ eq: (_column, kind) => ({
          in: async (_column, keys) => ({ data: keys.flatMap((key) => {
            const row = rows.get(`${kind}:${key}`);
            return row ? [row] : [];
          }) }),
        }) }),
        upsert: async (items) => {
          writes.push(...items);
          for (const item of items) rows.set(`${item.item_kind}:${item.lookup_key}`, item);
          return { error: null };
        },
      }),
    },
  };
}

describe("title details never use paid AI", () => {
  for (const kind of ["movie", "series"]) {
    test(`${kind}: unknown TMDB title is saved without AI and reused on the next sync`, async () => {
      const store = savedStore();
      const requests = [];
      globalThis.fetch = async (url) => {
        requests.push(String(url));
        if (!String(url).startsWith("https://api.themoviedb.org/3/")) throw new Error("Unexpected paid request");
        return Response.json({ results: [] });
      };
      const names = ["Unknown title (2024)"];
      const first = await resolveTitles(store.client, names, kind, { tmdb: "test-only" });
      expect(requests).toHaveLength(1);
      expect(first[names[0]]).toMatchObject({ source: "none", genres: [], cast: [], year: 2024 });
      expect(store.writes).toHaveLength(1);
      expect(store.writes[0]).toMatchObject({ item_kind: kind, cast_checked: true, source: "none" });
      const second = await resolveTitles(store.client, names, kind, { tmdb: "test-only" });
      expect(second).toEqual(first);
      expect(requests).toHaveLength(1);
      expect(store.writes).toHaveLength(1);
    });
  }

  test("missing TMDB key saves an unknown title without making any external request", async () => {
    const store = savedStore();
    let requests = 0;
    globalThis.fetch = async () => { requests++; throw new Error("No external lookup allowed"); };
    const result = await resolveTitles(store.client, ["Unknown title"], "movie", {});
    expect(result["Unknown title"]).toMatchObject({ source: "none", cast: [] });
    expect(store.writes).toHaveLength(1);
    expect(requests).toBe(0);
  });

  test("previously saved AI details are preserved without new requests", async () => {
    const store = savedStore();
    await store.client.from().upsert([{
      lookup_key: "saved film|2024", item_kind: "movie", resolved_title: "Saved Film",
      year: 2024, genres: ["Action"], cast_names: ["Example Actor"],
      cast_checked: true, source: "ai", poster_url: null, backdrop_url: null, overview: null,
    }]);
    let requests = 0;
    globalThis.fetch = async () => { requests++; throw new Error("Saved details must be reused"); };
    const result = await resolveTitles(store.client, ["Saved Film (2024)"], "movie", { tmdb: "test-only" });
    expect(result["Saved Film (2024)"]).toMatchObject({ source: "ai", genres: ["Action"], cast: ["Example Actor"] });
    expect(requests).toBe(0);
    expect(store.writes).toHaveLength(1);
  });
});