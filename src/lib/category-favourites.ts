/** Favourite live categories follow the account across playlists: a category
 *  starred on one playlist also counts on another with the same name. */
export type CategoryFavouriteRow = { playlistId: string; itemKind: string; itemId: string; title: string };

export const categoryKey = (name: string) => name.trim().toLocaleLowerCase().replace(/\s+/g, " ");

export function favouriteCategoryIdSet(rows: CategoryFavouriteRow[] | undefined, activeId: string | null | undefined, categories: { id: string; name: string }[] | undefined): Set<string> {
  const own = new Set<string>();
  const names = new Set<string>();
  for (const row of rows ?? []) {
    if (row.itemKind !== "live_category") continue;
    if (row.playlistId === activeId) own.add(row.itemId);
    names.add(categoryKey(row.title));
  }
  const ids = new Set(own);
  for (const category of categories ?? []) if (names.has(categoryKey(category.name))) ids.add(category.id);
  return ids;
}

/** Saved rows to remove when un-starring a category: every playlist's copy. */
export function matchingCategoryRows<T extends CategoryFavouriteRow>(rows: T[] | undefined, activeId: string, category: { id: string; name: string }): T[] {
  const key = categoryKey(category.name);
  return (rows ?? []).filter((row) => row.itemKind === "live_category" && ((row.playlistId === activeId && row.itemId === category.id) || categoryKey(row.title) === key));
}
