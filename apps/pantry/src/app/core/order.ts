import type { Category, Item, ListView } from '@rebuild/pantry-contract';

/** One heading and its items, as the page shows them. `category` is null for the uncategorized group. */
export interface Group {
  category: Category | null;
  items: Item[];
}

/**
 * The list as groups: categories in the order they were made, then the uncategorized items last.
 * An empty category is kept, so it can be seen and added to. The uncategorized group is left out
 * when it is empty and at least one category exists.
 */
export function groups(view: ListView): Group[] {
  const out: Group[] = view.categories.map((category) => ({
    category,
    items: view.items.filter((item) => item.categoryId === category.id),
  }));
  const known = new Set(view.categories.map((category) => category.id));
  const loose = view.items.filter((item) => item.categoryId === null || !known.has(item.categoryId));
  if (loose.length > 0 || out.length === 0) out.push({ category: null, items: loose });
  return out;
}

/** The ids of `ids` with `id` moved one place up (-1) or down (+1); null when it is already at that end. */
export function moved(ids: readonly string[], id: string, step: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  const other = next[to];
  if (other === undefined) return null;
  next[to] = id;
  next[from] = other;
  return next;
}

/** Where focus goes when `id` is deleted: the next item, else the one before, else nothing (null). */
export function neighborOf(ids: readonly string[], id: string): string | null {
  const at = ids.indexOf(id);
  if (at < 0) return null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

/** The view with one category's items put in the order of `itemIds`; every other item keeps its place. */
export function withOrder(view: ListView, categoryId: string | null, itemIds: readonly string[]): ListView {
  const byId = new Map(view.items.map((item) => [item.id, item]));
  const reordered = itemIds.map((id) => byId.get(id)).filter((item): item is Item => item !== undefined);
  const rest = view.items.filter((item) => item.categoryId !== categoryId);
  return { ...view, items: [...rest, ...reordered] };
}

export function tickedCount(view: ListView): number {
  return view.items.filter((item) => item.done).length;
}
