import { describe, expect, it } from 'vitest';
import { GAP, planOrder, positionAfter, type Placed } from './order';

const list = (n: number): Placed[] => Array.from({ length: n }, (_, i) => ({ id: `i${i}`, position: GAP * (i + 1) }));
const ids = (items: readonly Placed[]) => items.map((p) => p.id);

/** Applies a plan and returns the ids in their new stored order. */
function apply(current: readonly Placed[], wanted: readonly string[]): { order: string[]; writes: number } {
  const plan = planOrder(current, wanted);
  if (!plan.ok) throw new Error('not planned');
  const at = new Map(current.map((p) => [p.id, p.position]));
  for (const w of plan.writes) at.set(w.id, w.position);
  const positions = [...at.values()];
  expect(new Set(positions).size).toBe(positions.length);
  for (const p of positions) expect(Number.isInteger(p) && p > 0).toBe(true);
  return { order: [...at.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id), writes: plan.writes.length };
}

describe('planOrder', () => {
  it('writes nothing when the order is unchanged', () => {
    const cur = list(5);
    expect(apply(cur, ids(cur))).toEqual({ order: ids(cur), writes: 0 });
  });

  it('writes one row when one item moves, wherever it goes', () => {
    const cur = list(200);
    const names = ids(cur);
    for (const [from, to] of [[0, 199], [199, 0], [7, 8], [8, 7], [100, 3], [3, 100]] as const) {
      const wanted = names.slice();
      const [moved] = wanted.splice(from, 1);
      wanted.splice(to, 0, moved as string);
      const got = apply(cur, wanted);
      expect(got.order, `${from} to ${to}`).toEqual(wanted);
      expect(got.writes, `${from} to ${to}`).toBe(1);
    }
  });

  it('writes all but one row for a full reversal', () => {
    const cur = list(200);
    const wanted = ids(cur).reverse();
    const got = apply(cur, wanted);
    expect(got.order).toEqual(wanted);
    expect(got.writes).toBe(199);
  });

  it('numbers the list again when two neighbors have no room between them', () => {
    const cur: Placed[] = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }, { id: 'c', position: 3 }];
    const got = apply(cur, ['a', 'c', 'b']);
    expect(got.order).toEqual(['a', 'c', 'b']);
  });

  it('keeps working when the same item is moved to the front again and again', () => {
    let cur = list(4);
    for (let round = 0; round < 40; round += 1) {
      const order = cur.slice().sort((a, b) => a.position - b.position).map((p) => p.id);
      const wanted = [order[order.length - 1] as string, ...order.slice(0, -1)];
      const plan = planOrder(cur, wanted);
      if (!plan.ok) throw new Error('not planned');
      const at = new Map(cur.map((p) => [p.id, p.position]));
      for (const w of plan.writes) at.set(w.id, w.position);
      cur = [...at.entries()].map(([id, position]) => ({ id, position }));
      expect(cur.slice().sort((a, b) => a.position - b.position).map((p) => p.id), `round ${round}`).toEqual(wanted);
    }
  });

  it('refuses a list that is not the same set of ids', () => {
    const cur = list(3);
    expect(planOrder(cur, ['i0', 'i1']).ok).toBe(false);
    expect(planOrder(cur, ['i0', 'i1', 'i1']).ok).toBe(false);
    expect(planOrder(cur, ['i0', 'i1', 'other']).ok).toBe(false);
    expect(planOrder(cur, ['i0', 'i1', 'i2', 'i3']).ok).toBe(false);
    expect(planOrder([], []).ok).toBe(true);
  });
});

describe('positionAfter', () => {
  it('puts a new item one gap after the last', () => {
    expect(positionAfter([])).toBe(GAP);
    expect(positionAfter([{ id: 'a', position: 5 }, { id: 'b', position: 3000 }])).toBe(3000 + GAP);
  });
});
