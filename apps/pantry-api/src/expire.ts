import { LIMITS } from '@rebuild/pantry-contract';
import { CAPS, dayMinus } from './caps';
import type { Deps } from './env';
import { makeCtx } from './store';

/**
 * Deletes lists not used for `LIMITS.keepDays` days, as many as fit in `CAPS.cleanupRows` written rows
 * (counting index entries), and adds those rows to the day's count. Returns how many lists it deleted.
 */
export async function expireLists(db: D1Database, deps: Deps): Promise<number> {
  const c = makeCtx(db, deps);
  const cutoff = dayMinus(c.today, LIMITS.keepDays);
  const { results } = await db
    .prepare(
      `SELECT l.id AS id,
              2 + 2 * (SELECT COUNT(*) FROM categories WHERE list_id = l.id) + 2 * (SELECT COUNT(*) FROM items WHERE list_id = l.id) AS rows
         FROM lists l WHERE l.last_used_on < ? ORDER BY l.last_used_on, l.id LIMIT 500`,
    )
    .bind(cutoff)
    .all<{ id: string; rows: number }>();

  const chosen: string[] = [];
  let rows = 1; // the day's counter row
  for (const r of results) {
    if (rows + r.rows > CAPS.cleanupRows) break;
    rows += r.rows;
    chosen.push(r.id);
  }
  if (chosen.length === 0) return 0;
  const usage = db
    .prepare(
      `INSERT INTO usage (day, rows_written, lists_created) VALUES (?, ?, 0)
       ON CONFLICT (day) DO UPDATE SET rows_written = rows_written + excluded.rows_written`,
    )
    .bind(c.today, rows);
  const deletes = chosen.map((id) => db.prepare('DELETE FROM lists WHERE id = ?').bind(id));
  const out = await db.batch([usage, ...deletes]);
  if (deps.onWrite) deps.onWrite(out.reduce((n, r) => n + (r.meta.rows_written ?? 0), 0));
  return chosen.length;
}
