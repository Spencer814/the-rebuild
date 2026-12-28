import { applyD1Migrations, reset } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const one = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args);
const count = async (t: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;

describe('the migrations, from an empty database', () => {
  it('make the four tables, and applying them again changes nothing', async () => {
    await reset();
    await applyD1Migrations(env.DB, env.MIGRATIONS);
    await applyD1Migrations(env.DB, env.MIGRATIONS);
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('lists','categories','items','usage') ORDER BY name").all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(['categories', 'items', 'lists', 'usage']);
  });

  it('enforce the rules the Worker leans on', async () => {
    const list = 'A'.repeat(22);
    await one("INSERT INTO lists (id, name, created_on, last_used_on) VALUES (?, 'x', '2026-12-23', '2026-12-23')", list).run();
    await one("INSERT INTO categories (id, list_id, name, position) VALUES ('c1', ?, 'Dairy', 1024)", list).run();
    await one("INSERT INTO items (id, list_id, category_id, name, position) VALUES ('i1', ?, 'c1', 'milk', 1024)", list).run();
    // an item of a list that does not exist; a blank name; a category name used twice
    await expect(one("INSERT INTO items (id, list_id, name, position) VALUES ('i2', 'nope', 'x', 1)").run()).rejects.toThrow();
    await expect(one("INSERT INTO lists (id, name, created_on, last_used_on) VALUES ('B', '', '2026-12-23', '2026-12-23')").run()).rejects.toThrow();
    await expect(one("INSERT INTO categories (id, list_id, name, position) VALUES ('c2', ?, 'Dairy', 2048)", list).run()).rejects.toThrow();
    // deleting a category keeps its items; deleting a list removes everything under it
    await one("DELETE FROM categories WHERE id = 'c1'").run();
    expect(await one("SELECT category_id AS c FROM items WHERE id = 'i1'").first<{ c: string | null }>()).toEqual({ c: null });
    await one('DELETE FROM lists WHERE id = ?', list).run();
    expect([await count('items'), await count('categories'), await count('lists')]).toEqual([0, 0, 0]);
  });
});
