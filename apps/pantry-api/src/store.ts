import { LIMITS, type Category, type ChangeItem, type CreateItem, type Item, type List, type ListView } from '@rebuild/pantry-contract';
import { CAPS, dayOf, secondsToMidnight } from './caps';
import type { Deps } from './env';
import { ApiError } from './errors';
import { GAP, planOrder, positionAfter, type Placed } from './order';

/*
 * Every change is one `db.batch()`, which D1 runs as one transaction. Before it runs, the Worker counts the rows
 * it will write and adds that to the day's row in `usage` inside the same batch. The counts are deliberately high:
 * a row in an indexed table also writes its index entries, so each count includes them. `test/usage.test.ts`
 * compares every count with the rows D1 reports.
 */

export interface Ctx {
  db: D1Database;
  deps: Deps;
  today: string;
}

export function makeCtx(db: D1Database, deps: Deps): Ctx {
  return { db, deps, today: dayOf(deps.now()) };
}

interface ListRow {
  id: string;
  name: string;
  version: number;
  last_used_on: string;
}
interface ItemRow {
  id: string;
  list_id: string;
  category_id: string | null;
  name: string;
  note: string;
  done: number;
  position: number;
}
interface CategoryRow {
  id: string;
  name: string;
  position: number;
}

const toItem = (r: ItemRow): Item => ({ id: r.id, categoryId: r.category_id, name: r.name, note: r.note, done: r.done === 1 });
const toCategory = (r: CategoryRow): Category => ({ id: r.id, name: r.name });

// Rows written, counting index entries (see the note above).
const COST = {
  listInsert: 2,
  listDelete: 2,
  listRename: 1, // the row; `version` is counted apart, as its own statement
  itemInsert: 2,
  itemDelete: 2,
  itemEdit: 1,
  itemMove: 3, // the row, plus one index entry removed and one added
  categoryInsert: 2,
  categoryDelete: 2,
  categoryRename: 3,
  versionBump: 1,
  touch: 1, // last_used_on sits in an index, so changing it costs one more
  usage: 1,
} as const;

async function loadList(c: Ctx, id: string): Promise<ListRow> {
  const row = await c.db.prepare('SELECT id, name, version, last_used_on FROM lists WHERE id = ?').bind(id).first<ListRow>();
  if (!row) throw new ApiError('not_found');
  return row;
}

async function usageToday(c: Ctx): Promise<{ rows: number; lists: number }> {
  const row = await c.db
    .prepare('SELECT rows_written, lists_created FROM usage WHERE day = ?')
    .bind(c.today)
    .first<{ rows_written: number; lists_created: number }>();
  return { rows: row?.rows_written ?? 0, lists: row?.lists_created ?? 0 };
}

function usageStatement(c: Ctx, rows: number, lists: number): D1PreparedStatement {
  return c.db
    .prepare(
      `INSERT INTO usage (day, rows_written, lists_created) VALUES (?, ?, ?)
       ON CONFLICT (day) DO UPDATE SET rows_written = rows_written + excluded.rows_written,
                                       lists_created = lists_created + excluded.lists_created`,
    )
    .bind(c.today, rows, lists);
}

function overCap(rows: number, used: number): boolean {
  return used + rows > CAPS.rowsPerDay;
}

function capError(c: Ctx): ApiError {
  return new ApiError('daily_cap', { retryAfter: secondsToMidnight(c.deps.now()) });
}

/**
 * Runs `stmts` as one transaction, counted against the day. Returns the list's new version.
 * `must` names a statement (by its place in `stmts`) that has to change a row: a guarded insert that wrote nothing
 * means another request got there first, and the answer is `must.error`. Only in that race, the batch has still
 * bumped the version and counted its rows; neither does harm (a client just reloads, and the counts run high).
 *
 * The daily row cap is read before the batch and added to inside it, so concurrent requests can pass it by about
 * one request's rows. That is accepted: the cap is 60,000 and D1's Free allowance is 100,000, so there is room.
 */
async function commit(
  c: Ctx,
  list: ListRow,
  dataRows: number,
  stmts: D1PreparedStatement[],
  must?: { stmt: number; error: ApiError },
): Promise<number> {
  const touch = list.last_used_on !== c.today;
  const rows = dataRows + COST.versionBump + (touch ? COST.touch : 0) + COST.usage;
  const used = await usageToday(c);
  if (overCap(rows, used.rows)) throw capError(c);
  // last_used_on is only named when the day changes: naming it rewrites its index entry even for the same value.
  const bump = touch
    ? c.db.prepare('UPDATE lists SET version = version + 1, last_used_on = ? WHERE id = ?').bind(c.today, list.id)
    : c.db.prepare('UPDATE lists SET version = version + 1 WHERE id = ?').bind(list.id);
  const read = c.db.prepare('SELECT version FROM lists WHERE id = ?').bind(list.id);
  const results = await c.db.batch([usageStatement(c, rows, 0), ...stmts, bump, read]);
  report(c, results);
  // The usage statement comes first, so `stmts[n]` is `results[n + 1]`.
  if (must && results[must.stmt + 1]?.meta.changes === 0) throw must.error;
  const last = results[results.length - 1] as D1Result<{ version: number }>;
  const version = last.results[0]?.version;
  if (version === undefined) throw new ApiError('not_found');
  return version;
}

function report(c: Ctx, results: D1Result[]): void {
  if (!c.deps.onWrite) return;
  let n = 0;
  for (const r of results) n += r.meta.rows_written ?? 0;
  c.deps.onWrite(n);
}

async function itemsOf(c: Ctx, listId: string): Promise<ItemRow[]> {
  const { results } = await c.db
    .prepare('SELECT id, list_id, category_id, name, note, done, position FROM items WHERE list_id = ? ORDER BY position, id')
    .bind(listId)
    .all<ItemRow>();
  return results;
}

async function categoriesOf(c: Ctx, listId: string): Promise<CategoryRow[]> {
  const { results } = await c.db
    .prepare('SELECT id, name, position FROM categories WHERE list_id = ? ORDER BY position, id')
    .bind(listId)
    .all<CategoryRow>();
  return results;
}

async function requireCategory(c: Ctx, listId: string, categoryId: string): Promise<void> {
  const row = await c.db.prepare('SELECT id FROM categories WHERE id = ? AND list_id = ?').bind(categoryId, listId).first();
  if (!row) throw new ApiError('not_found');
}

async function itemRow(c: Ctx, listId: string, itemId: string): Promise<ItemRow> {
  const row = await c.db
    .prepare('SELECT id, list_id, category_id, name, note, done, position FROM items WHERE id = ? AND list_id = ?')
    .bind(itemId, listId)
    .first<ItemRow>();
  if (!row) throw new ApiError('not_found');
  return row;
}

async function groupOf(c: Ctx, listId: string, categoryId: string | null): Promise<Placed[]> {
  const { results } = await c.db
    .prepare('SELECT id, position FROM items WHERE list_id = ? AND category_id IS ? ORDER BY position, id')
    .bind(listId, categoryId)
    .all<Placed>();
  return results;
}

// ---- lists

export interface Changed<T> {
  value: T;
  version: number;
}

export async function createList(c: Ctx, name: string): Promise<Changed<List>> {
  const used = await usageToday(c);
  const rows = COST.listInsert + COST.usage;
  if (used.lists + 1 > CAPS.listsPerDay || overCap(rows, used.rows)) throw capError(c);
  const id = c.deps.newListId();
  const results = await c.db.batch([
    usageStatement(c, rows, 1),
    c.db.prepare('INSERT INTO lists (id, name, created_on, last_used_on, version) VALUES (?, ?, ?, ?, 1)').bind(id, name, c.today, c.today),
  ]);
  report(c, results);
  return { value: { id, name, version: 1 }, version: 1 };
}

/** Reads a list. A list not used today has its last-used day moved to today (one write a day), unless the day's cap is reached. */
export async function readList(c: Ctx, id: string): Promise<ListView> {
  const list = await loadList(c, id);
  const version = list.version;
  if (list.last_used_on !== c.today) {
    const rows = COST.touch + 1 + COST.usage;
    const used = await usageToday(c);
    if (!overCap(rows, used.rows)) {
      const results = await c.db.batch([
        usageStatement(c, rows, 0),
        c.db.prepare('UPDATE lists SET last_used_on = ? WHERE id = ?').bind(c.today, id),
      ]);
      report(c, results);
    }
  }
  const [categories, items] = await Promise.all([categoriesOf(c, id), itemsOf(c, id)]);
  return { list: { id, name: list.name, version }, categories: categories.map(toCategory), items: items.map(toItem) };
}

export async function renameList(c: Ctx, id: string, name: string): Promise<Changed<List>> {
  const list = await loadList(c, id);
  const version = await commit(c, list, COST.listRename, [c.db.prepare('UPDATE lists SET name = ? WHERE id = ?').bind(name, id)]);
  return { value: { id, name, version }, version };
}

export async function deleteList(c: Ctx, id: string): Promise<void> {
  await loadList(c, id);
  const counts = await c.db
    .prepare('SELECT (SELECT COUNT(*) FROM categories WHERE list_id = ?1) AS cats, (SELECT COUNT(*) FROM items WHERE list_id = ?1) AS items')
    .bind(id)
    .first<{ cats: number; items: number }>();
  const rows = COST.listDelete + (counts?.cats ?? 0) * COST.categoryDelete + (counts?.items ?? 0) * COST.itemDelete + COST.usage;
  const used = await usageToday(c);
  if (overCap(rows, used.rows)) throw capError(c);
  const results = await c.db.batch([usageStatement(c, rows, 0), c.db.prepare('DELETE FROM lists WHERE id = ?').bind(id)]);
  report(c, results);
}

// ---- items

export async function createItem(c: Ctx, listId: string, input: CreateItem): Promise<Changed<Item>> {
  const list = await loadList(c, listId);
  const count = await c.db.prepare('SELECT COUNT(*) AS n FROM items WHERE list_id = ?').bind(listId).first<{ n: number }>();
  if ((count?.n ?? 0) >= LIMITS.itemsPerList) throw new ApiError('list_full');
  const categoryId = input.categoryId ?? null;
  if (categoryId !== null) await requireCategory(c, listId, categoryId);
  const position = positionAfter(await groupOf(c, listId, categoryId));
  const id = c.deps.newRowId();
  const note = input.note ?? '';
  // The limit is part of the insert, so two requests that both saw 199 items cannot both add one: the second
  // writes nothing and answers `list_full`. The count above only spares the common case a write.
  const version = await commit(
    c,
    list,
    COST.itemInsert,
    [
      c.db
        .prepare(
          `INSERT INTO items (id, list_id, category_id, name, note, done, position)
           SELECT ?1, ?2, ?3, ?4, ?5, 0, ?6 WHERE (SELECT COUNT(*) FROM items WHERE list_id = ?2) < ?7`,
        )
        .bind(id, listId, categoryId, input.name, note, position, LIMITS.itemsPerList),
    ],
    { stmt: 0, error: new ApiError('list_full') },
  );
  return { value: { id, categoryId, name: input.name, note, done: false }, version };
}

export async function changeItem(c: Ctx, listId: string, itemId: string, input: ChangeItem): Promise<Changed<Item>> {
  const list = await loadList(c, listId);
  const row = await itemRow(c, listId, itemId);
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  let rows: number = COST.itemEdit;
  if (input.name !== undefined) {
    sets.push('name = ?');
    values.push(input.name);
  }
  if (input.note !== undefined) {
    sets.push('note = ?');
    values.push(input.note);
  }
  if (input.done !== undefined) {
    sets.push('done = ?');
    values.push(input.done ? 1 : 0);
  }
  if (input.categoryId !== undefined && input.categoryId !== row.category_id) {
    if (input.categoryId !== null) await requireCategory(c, listId, input.categoryId);
    const categoryId = input.categoryId;
    // An item that changes category goes last in the new one.
    const position = positionAfter(await groupOf(c, listId, categoryId));
    sets.push('category_id = ?', 'position = ?');
    values.push(categoryId, position);
    rows = COST.itemMove;
  }
  if (sets.length === 0) return { value: toItem(row), version: list.version };
  const version = await commit(c, list, rows, [
    c.db.prepare(`UPDATE items SET ${sets.join(', ')} WHERE id = ? AND list_id = ?`).bind(...values, itemId, listId),
  ]);
  const next = await itemRow(c, listId, itemId);
  return { value: toItem(next), version };
}

export async function deleteItem(c: Ctx, listId: string, itemId: string): Promise<number> {
  const list = await loadList(c, listId);
  await itemRow(c, listId, itemId);
  return commit(c, list, COST.itemDelete, [c.db.prepare('DELETE FROM items WHERE id = ? AND list_id = ?').bind(itemId, listId)]);
}

/** Puts one category's items in a new order. Only rows whose position changed are written. */
export async function reorder(c: Ctx, listId: string, categoryId: string | null, wanted: readonly string[]): Promise<Changed<Item[]>> {
  const list = await loadList(c, listId);
  if (categoryId !== null) await requireCategory(c, listId, categoryId);
  const current = await groupOf(c, listId, categoryId);
  const plan = planOrder(current, wanted);
  if (!plan.ok) throw new ApiError('order_mismatch');
  let version = list.version;
  if (plan.writes.length > 0) {
    version = await commit(
      c,
      list,
      plan.writes.length * COST.itemMove,
      plan.writes.map((w) => c.db.prepare('UPDATE items SET position = ? WHERE id = ? AND list_id = ?').bind(w.position, w.id, listId)),
    );
  }
  const all = await itemsOf(c, listId);
  const items = all.filter((r) => r.category_id === categoryId).map(toItem);
  return { value: items, version };
}

export async function removeTicked(c: Ctx, listId: string): Promise<Changed<number>> {
  const list = await loadList(c, listId);
  const ticked = await c.db.prepare('SELECT COUNT(*) AS n FROM items WHERE list_id = ? AND done = 1').bind(listId).first<{ n: number }>();
  const n = ticked?.n ?? 0;
  if (n === 0) return { value: 0, version: list.version };
  const version = await commit(c, list, n * COST.itemDelete, [c.db.prepare('DELETE FROM items WHERE list_id = ? AND done = 1').bind(listId)]);
  return { value: n, version };
}

// ---- categories

async function nameTaken(c: Ctx, listId: string, name: string, exceptId?: string): Promise<boolean> {
  const row = await c.db
    .prepare('SELECT id FROM categories WHERE list_id = ? AND name = ? AND id IS NOT ?')
    .bind(listId, name, exceptId ?? null)
    .first();
  return row !== null;
}

export async function createCategory(c: Ctx, listId: string, name: string): Promise<Changed<Category>> {
  const list = await loadList(c, listId);
  const existing = await categoriesOf(c, listId);
  if (existing.length >= LIMITS.categoriesPerList) throw new ApiError('too_many_categories');
  if (existing.some((e) => e.name === name)) throw new ApiError('name_taken');
  const id = c.deps.newRowId();
  const position = positionAfter(existing);
  const version = await commit(c, list, COST.categoryInsert, [
    c.db.prepare('INSERT INTO categories (id, list_id, name, position) VALUES (?, ?, ?, ?)').bind(id, listId, name, position),
  ]);
  return { value: { id, name }, version };
}

export async function renameCategory(c: Ctx, listId: string, categoryId: string, name: string): Promise<Changed<Category>> {
  const list = await loadList(c, listId);
  await requireCategory(c, listId, categoryId);
  if (await nameTaken(c, listId, name, categoryId)) throw new ApiError('name_taken');
  const version = await commit(c, list, COST.categoryRename, [
    c.db.prepare('UPDATE categories SET name = ? WHERE id = ? AND list_id = ?').bind(name, categoryId, listId),
  ]);
  return { value: { id: categoryId, name }, version };
}

/** The category goes; its items stay, with no category (the database sets that). */
export async function deleteCategory(c: Ctx, listId: string, categoryId: string): Promise<number> {
  const list = await loadList(c, listId);
  await requireCategory(c, listId, categoryId);
  const n = await c.db.prepare('SELECT COUNT(*) AS n FROM items WHERE category_id = ?').bind(categoryId).first<{ n: number }>();
  // Items that lose their category go last in "No category", so they keep a sensible place.
  const rest = await groupOf(c, listId, null);
  let next = positionAfter(rest);
  const moves = await c.db.prepare('SELECT id FROM items WHERE category_id = ? ORDER BY position, id').bind(categoryId).all<{ id: string }>();
  const stmts: D1PreparedStatement[] = [];
  for (const m of moves.results) {
    stmts.push(c.db.prepare('UPDATE items SET category_id = NULL, position = ? WHERE id = ?').bind(next, m.id));
    next += GAP;
  }
  stmts.push(c.db.prepare('DELETE FROM categories WHERE id = ? AND list_id = ?').bind(categoryId, listId));
  return commit(c, list, COST.categoryDelete + (n?.n ?? 0) * COST.itemMove, stmts);
}
