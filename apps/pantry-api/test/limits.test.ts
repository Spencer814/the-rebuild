import { API, ErrorBody, LIMITS } from '@rebuild/pantry-contract';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { CAPS, dayOf } from '../src/caps';
import { clockAt, depsWith, realApi } from './api';
import { add, mkList, view } from './cases';

/** A limiter that lets `allowed` calls through and refuses the rest. */
function limiter(allowed: number): RateLimit & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async limit({ key }) {
      calls.push(key);
      return { success: calls.length <= allowed };
    },
  };
}

describe('per-address limits', () => {
  it('answers 429 rate_limited with Retry-After once the limiter refuses, and reads are on their own limiter', async () => {
    const change = limiter(2);
    const api = realApi(depsWith(clockAt()), { CHANGE_LIMIT: change });
    const id = await mkList(api); // not a "change": it is a new list
    expect((await api('POST', `${API}/lists/${id}/items`, { name: 'a' })).status).toBe(201);
    expect((await api('POST', `${API}/lists/${id}/items`, { name: 'b' })).status).toBe(201);
    const refused = await api('POST', `${API}/lists/${id}/items`, { name: 'c' });
    expect(refused.status).toBe(429);
    expect(ErrorBody.parse(refused.json).error.code).toBe('rate_limited');
    expect(refused.headers.get('retry-after')).toBe(String(CAPS.ratePeriod));
    expect((await view(api, id)).items.map((i) => i.name)).toEqual(['a', 'b']);
  });

  it('keys the limiter by the caller address and never by anything in the request body or path', async () => {
    const create = limiter(10);
    const api = realApi(depsWith(clockAt()), { NEW_LIST_LIMIT: create });
    await api('POST', `${API}/lists`, { name: 'one' }, { 'cf-connecting-ip': '203.0.113.9' });
    await api('POST', `${API}/lists`, { name: 'two' });
    expect(create.calls).toEqual(['203.0.113.9', 'none']);
  });

  it('refuses a new list through the new-list limiter', async () => {
    const api = realApi(depsWith(clockAt()), { NEW_LIST_LIMIT: limiter(0) });
    const r = await api('POST', `${API}/lists`, { name: 'x' });
    expect(r.status).toBe(429);
    expect(r.headers.get('retry-after')).toBe(String(CAPS.ratePeriod));
  });
});

describe('the daily cap', () => {
  const today = () => dayOf(clockAt().ms);

  it('stops changes at the row cap, keeps reading, and starts again the next day', async () => {
    const clock = clockAt('2026-12-23T12:00:00Z');
    const api = realApi(depsWith(clock));
    const id = await mkList(api);
    await add(api, id, 'milk');
    await env.DB.prepare('UPDATE usage SET rows_written = ? WHERE day = ?').bind(CAPS.rowsPerDay - 1, today()).run();
    const refused = await api('POST', `${API}/lists/${id}/items`, { name: 'eggs' });
    expect(refused.status).toBe(429);
    expect(ErrorBody.parse(refused.json).error.code).toBe('daily_cap');
    expect(refused.headers.get('retry-after')).toBe(String(12 * 3600)); // noon to midnight
    expect((await view(api, id)).items.map((i) => i.name)).toEqual(['milk']); // reading still works
    expect((await api('POST', `${API}/lists`, { name: 'new' })).status).toBe(429);
    clock.ms += 13 * 3600 * 1000; // past midnight
    expect((await api('POST', `${API}/lists/${id}/items`, { name: 'eggs' })).status).toBe(201);
  });

  it('stops new lists at 500 a day but lets existing lists change', async () => {
    const api = realApi(depsWith(clockAt()));
    const id = await mkList(api);
    await env.DB.prepare('UPDATE usage SET lists_created = ? WHERE day = ?').bind(CAPS.listsPerDay, today()).run();
    const refused = await api('POST', `${API}/lists`, { name: 'one too many' });
    expect(refused.status).toBe(429);
    expect(ErrorBody.parse(refused.json).error.code).toBe('daily_cap');
    expect((await api('POST', `${API}/lists/${id}/items`, { name: 'still works' })).status).toBe(201);
  });

  it('is reached by repeated full reversals of a 200-item list, and the count never passes the cap', async () => {
    const api = realApi(depsWith(clockAt()));
    const id = await mkList(api);
    // Fill the list straight into the database: 200 requests would only slow this test down.
    const stmts = Array.from({ length: LIMITS.itemsPerList }, (_, i) =>
      env.DB.prepare('INSERT INTO items (id, list_id, category_id, name, note, done, position) VALUES (?, ?, NULL, ?, \'\', 0, ?)').bind(crypto.randomUUID(), id, `item ${i}`, (i + 1) * 1024),
    );
    await env.DB.batch(stmts);
    let reversals = 0;
    let last = 200;
    for (;;) {
      const ids = (await view(api, id)).items.map((i) => i.id).reverse();
      const r = await api('PUT', `${API}/lists/${id}/order`, { categoryId: null, itemIds: ids });
      if (r.status === 429) {
        expect(ErrorBody.parse(r.json).error.code).toBe('daily_cap');
        break;
      }
      expect(r.status).toBe(200);
      reversals += 1;
      last = r.json.items.length;
      expect(reversals).toBeLessThan(400);
    }
    expect(last).toBe(200);
    expect(reversals).toBeGreaterThan(20);
    const row = await env.DB.prepare('SELECT rows_written FROM usage WHERE day = ?').bind(today()).first<{ rows_written: number }>();
    expect(row!.rows_written).toBeLessThanOrEqual(CAPS.rowsPerDay);
    expect((await view(api, id)).items).toHaveLength(200); // reads still work
  });
});

/**
 * A database whose item count is read before another request fills the list: `fill` runs right after the
 * count answers, which is the gap between the Worker's check and its insert.
 */
function filledAfterCount(fill: () => Promise<unknown>): D1Database {
  return new Proxy(env.DB, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      if (prop !== 'prepare') return typeof value === 'function' ? value.bind(target) : value;
      return (sql: string) => {
        const statement = target.prepare(sql);
        if (!sql.includes('COUNT(*) AS n FROM items')) return statement;
        return {
          bind: (...values: unknown[]) => {
            const bound = statement.bind(...values);
            return {
              first: async () => {
                const row = await bound.first();
                await fill();
                return row;
              },
            };
          },
        } as unknown as D1PreparedStatement;
      };
    },
  });
}

describe('the item limit holds when two requests race', () => {
  it('refuses the 201st item with list_full and leaves the list at 200', async () => {
    const api = realApi(depsWith(clockAt()));
    const id = await mkList(api);
    const insert = (name: string, position: number) =>
      env.DB.prepare("INSERT INTO items (id, list_id, category_id, name, note, done, position) VALUES (?, ?, NULL, ?, '', 0, ?)").bind(crypto.randomUUID(), id, name, position);
    await env.DB.batch(Array.from({ length: LIMITS.itemsPerList - 1 }, (_, i) => insert(`item ${i}`, (i + 1) * 1024)));

    // The list holds 199 when the Worker counts; the other request adds the 200th before this one inserts.
    const racing = realApi(depsWith(clockAt()), { DB: filledAfterCount(() => insert('the other request', 999_999).run()) });
    const refused = await racing('POST', `${API}/lists/${id}/items`, { name: 'one too many' });
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.json).error.code).toBe('list_full');

    const items = (await view(api, id)).items;
    expect(items).toHaveLength(LIMITS.itemsPerList);
    expect(items.map((i) => i.name)).not.toContain('one too many');
  });
});
