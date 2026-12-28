import { API } from '@rebuild/pantry-contract';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { dayOf } from '../src/caps';
import { clockAt, depsWith, realApi } from './api';
import { add, mkList, view } from './cases';

/*
 * The row count must never be lower than what D1 reports. For each kind of change, the rows we add to the day's
 * count are compared with the rows D1 says the batch wrote (`meta.rows_written`, summed over the batch).
 */
function harness() {
  const clock = clockAt();
  let actual = 0;
  const api = realApi(depsWith(clock, { onWrite: (n) => (actual = n) }));
  const used = async () =>
    (await env.DB.prepare('SELECT rows_written AS n FROM usage WHERE day = ?').bind(dayOf(clock.ms)).first<{ n: number }>())?.n ?? 0;
  /** Runs one change; returns [counted, reported]. */
  async function measure(run: () => Promise<unknown>): Promise<[number, number]> {
    const before = await used();
    actual = -1;
    await run();
    return [(await used()) - before, actual];
  }
  return { api, clock, measure };
}

describe('the row count is never lower than what D1 reports', () => {
  async function seeded() {
    const h = harness();
    const id = await mkList(h.api);
    const cat = (await h.api('POST', `${API}/lists/${id}/categories`, { name: 'Dairy' })).json.id as string;
    const items = [] as { id: string }[];
    for (let i = 0; i < 12; i++) items.push(await add(h.api, id, `item ${i}`));
    return { ...h, id, cat, items };
  }

  it('for new lists and later reads', async () => {
    const h = harness();
    const [c, a] = await h.measure(() => mkList(h.api));
    expect(a).toBeGreaterThan(0);
    expect(c).toBeGreaterThanOrEqual(a);
    const id = (await env.DB.prepare('SELECT id FROM lists').first<{ id: string }>())!.id;
    h.clock.ms += 86_400_000; // the next day: the first read writes the last-used day
    const [c2, a2] = await h.measure(() => view(h.api, id));
    expect(a2).toBeGreaterThan(0);
    expect(c2).toBeGreaterThanOrEqual(a2);
    const [c3, a3] = await h.measure(() => view(h.api, id)); // the second read the same day writes nothing
    expect([c3, a3]).toEqual([0, -1]);
  });

  it('for list, item and category changes', async () => {
    const s = await seeded();
    const base = `${API}/lists/${s.id}`;
    const changes: [string, () => Promise<unknown>][] = [
      ['rename list', () => s.api('PATCH', base, { name: 'Renamed' })],
      ['add item', () => s.api('POST', `${base}/items`, { name: 'new', categoryId: s.cat })],
      ['edit name', () => s.api('PATCH', `${base}/items/${s.items[0]!.id}`, { name: 'edited' })],
      ['tick', () => s.api('PATCH', `${base}/items/${s.items[1]!.id}`, { done: true })],
      ['move to category', () => s.api('PATCH', `${base}/items/${s.items[2]!.id}`, { categoryId: s.cat })],
      ['delete item', () => s.api('DELETE', `${base}/items/${s.items[3]!.id}`)],
      ['add category', () => s.api('POST', `${base}/categories`, { name: 'Bakery' })],
      ['rename category', () => s.api('PATCH', `${base}/categories/${s.cat}`, { name: 'Cold' })],
      ['remove ticked', () => s.api('POST', `${base}/remove-ticked`)],
      ['delete category with items', () => s.api('DELETE', `${base}/categories/${s.cat}`)],
    ];
    for (const [label, run] of changes) {
      const [counted, reported] = await s.measure(run);
      expect(reported, label).toBeGreaterThan(0);
      expect(counted, label).toBeGreaterThanOrEqual(reported);
    }
  });

  it('for reorders: one move, a swap, and a full reversal', async () => {
    const s = await seeded();
    const order = async () => (await view(s.api, s.id)).items.map((i) => i.id);
    const put = (ids: string[]) => s.api('PUT', `${API}/lists/${s.id}/order`, { categoryId: null, itemIds: ids });
    for (const make of [
      (ids: string[]) => [ids[ids.length - 1]!, ...ids.slice(0, -1)], // last to first: one row
      (ids: string[]) => [ids[1]!, ids[0]!, ...ids.slice(2)], // swap two
      (ids: string[]) => ids.slice().reverse(), // everything
    ]) {
      const ids = make(await order());
      const [counted, reported] = await s.measure(() => put(ids));
      expect(reported).toBeGreaterThan(0);
      expect(counted).toBeGreaterThanOrEqual(reported);
    }
  });

  it('for deleting a list with its items', async () => {
    const s = await seeded();
    const [counted, reported] = await s.measure(() => s.api('DELETE', `${API}/lists/${s.id}`));
    expect(reported).toBeGreaterThan(0);
    expect(counted).toBeGreaterThanOrEqual(reported);
  });

  it('writes nothing, and counts nothing, for a reorder that changes nothing', async () => {
    const s = await seeded();
    const ids = (await view(s.api, s.id)).items.map((i) => i.id);
    const [counted] = await s.measure(() => s.api('PUT', `${API}/lists/${s.id}/order`, { categoryId: null, itemIds: ids }));
    expect(counted).toBe(0);
  });
});
