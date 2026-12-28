import { API, LIMITS } from '@rebuild/pantry-contract';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { CAPS, dayOf } from '../src/caps';
import { expireLists } from '../src/expire';
import { clockAt, depsWith, realApi } from './api';
import { add, mkList } from './cases';

const DAY = 86_400_000;

describe('expiry', () => {
  it('deletes a list 30 days after its last use, with its items and categories, and nothing sooner', async () => {
    const clock = clockAt();
    const deps = depsWith(clock);
    const api = realApi(deps);
    const old = await mkList(api, 'old');
    await add(api, old, 'milk');
    await api('POST', `${API}/lists/${old}/categories`, { name: 'Dairy' });
    const kept = await mkList(api, 'kept');

    clock.ms += LIMITS.keepDays * DAY; // 30 days after: still kept
    expect(await expireLists(env.DB, deps)).toBe(0);
    expect((await api('GET', `${API}/lists/${old}`)).status).toBe(200); // reading moves its last-used day to today

    clock.ms += LIMITS.keepDays * DAY + DAY; // 31 days with no use: gone
    expect(await expireLists(env.DB, deps)).toBe(2);
    expect((await api('GET', `${API}/lists/${old}`)).status).toBe(404);
    expect((await api('GET', `${API}/lists/${kept}`)).status).toBe(404);
    for (const t of ['items', 'categories', 'lists']) {
      expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n, t).toBe(0);
    }
  });

  it('a list used on day 29 survives day 31', async () => {
    const clock = clockAt();
    const deps = depsWith(clock);
    const api = realApi(deps);
    const id = await mkList(api);
    clock.ms += 29 * DAY;
    await add(api, id, 'milk'); // a change counts as use
    clock.ms += 2 * DAY;
    expect(await expireLists(env.DB, deps)).toBe(0);
    expect((await api('GET', `${API}/lists/${id}`)).status).toBe(200);
  });

  it('deletes at most about 20,000 rows a run, counts them against the day, and finishes on the next run', async () => {
    const clock = clockAt();
    const deps = depsWith(clock);
    const old = dayOf(clock.ms - 60 * DAY);
    const n = 60;
    const makes: D1PreparedStatement[] = [];
    for (let i = 0; i < n; i++) {
      const id = `${String(i).padStart(2, '0')}${'x'.repeat(20)}`;
      makes.push(env.DB.prepare('INSERT INTO lists (id, name, created_on, last_used_on, version) VALUES (?, ?, ?, ?, 1)').bind(id, `l${i}`, old, old));
      makes.push(
        env.DB.prepare(
          `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
           INSERT INTO items (id, list_id, category_id, name, note, done, position) SELECT ? || '-' || i, ?, NULL, 'x', '', 0, i * 1024 FROM n`,
        ).bind(id, id),
      );
    }
    await env.DB.batch(makes);
    let wrote = 0;
    const counted = { ...deps, onWrite: (r: number) => (wrote = r) };
    const first = await expireLists(env.DB, counted);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(n);
    const usage = await env.DB.prepare('SELECT rows_written AS r FROM usage WHERE day = ?').bind(dayOf(clock.ms)).first<{ r: number }>();
    expect(usage!.r).toBeLessThanOrEqual(CAPS.cleanupRows);
    expect(usage!.r).toBeGreaterThanOrEqual(wrote); // our count is not lower than what D1 reported
    const second = await expireLists(env.DB, counted);
    const third = await expireLists(env.DB, counted);
    expect(first + second + third).toBe(n);
  });
});
