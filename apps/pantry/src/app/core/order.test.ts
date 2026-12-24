import type { ListView } from '@rebuild/pantry-contract';
import { describe, expect, it } from 'vitest';
import { groups, moved, neighborOf, tickedCount, withOrder } from './order';

const DAIRY = '11111111-1111-4111-8111-111111111111';
const BAKERY = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function view(): ListView {
  return {
    list: { id: 'AbCdEfGhIjKlMnOpQrStUv', name: 'Groceries', version: 3 },
    categories: [
      { id: DAIRY, name: 'Dairy' },
      { id: BAKERY, name: 'Bakery' },
    ],
    items: [
      { id: id(1), categoryId: DAIRY, name: 'Milk', note: '', done: false },
      { id: id(2), categoryId: null, name: 'Batteries', note: 'AA', done: true },
      { id: id(3), categoryId: DAIRY, name: 'Butter', note: '', done: true },
      { id: id(4), categoryId: DAIRY, name: 'Yogurt', note: '', done: false },
    ],
  };
}

describe('groups', () => {
  it('lists categories in the order made, keeps an empty one, and puts uncategorized items last', () => {
    const out = groups(view());
    expect(out.map((group) => group.category?.name ?? null)).toEqual(['Dairy', 'Bakery', null]);
    expect(out.map((group) => group.items.map((item) => item.name))).toEqual([
      ['Milk', 'Butter', 'Yogurt'],
      [],
      ['Batteries'],
    ]);
  });

  it('leaves the uncategorized group out when it is empty and a category exists', () => {
    const v = view();
    v.items = v.items.filter((item) => item.categoryId !== null);
    expect(groups(v).map((group) => group.category?.name ?? null)).toEqual(['Dairy', 'Bakery']);
  });

  it('shows one empty uncategorized group for a list with nothing in it', () => {
    const v = view();
    v.categories = [];
    v.items = [];
    expect(groups(v)).toEqual([{ category: null, items: [] }]);
  });

  it('shows an item whose category is unknown as uncategorized, so nothing is hidden', () => {
    const v = view();
    v.categories = [{ id: BAKERY, name: 'Bakery' }];
    const loose = groups(v).at(-1);
    expect(loose?.category).toBeNull();
    expect(loose?.items).toHaveLength(4);
  });
});

describe('moved', () => {
  const ids = [id(1), id(3), id(4)];

  it('swaps an item with its neighbor', () => {
    expect(moved(ids, id(3), -1)).toEqual([id(3), id(1), id(4)]);
    expect(moved(ids, id(3), 1)).toEqual([id(1), id(4), id(3)]);
  });

  it('gives null at either end and for an id that is not there', () => {
    expect(moved(ids, id(1), -1)).toBeNull();
    expect(moved(ids, id(4), 1)).toBeNull();
    expect(moved(ids, id(9), 1)).toBeNull();
  });

  it('never changes which ids are in the list, and leaves the input alone', () => {
    const next = moved(ids, id(1), 1);
    expect([...(next ?? [])].sort()).toEqual([...ids].sort());
    expect(ids).toEqual([id(1), id(3), id(4)]);
  });
});

describe('neighborOf', () => {
  const ids = [id(1), id(3), id(4)];

  it('picks the next item, then the one before, then nothing', () => {
    expect(neighborOf(ids, id(1))).toBe(id(3));
    expect(neighborOf(ids, id(4))).toBe(id(3));
    expect(neighborOf([id(1)], id(1))).toBeNull();
    expect(neighborOf(ids, id(9))).toBeNull();
  });
});

describe('withOrder', () => {
  it('reorders one category and leaves the others as they were', () => {
    const next = withOrder(view(), DAIRY, [id(4), id(1), id(3)]);
    const out = groups(next);
    expect(out[0]?.items.map((item) => item.name)).toEqual(['Yogurt', 'Milk', 'Butter']);
    expect(out[2]?.items.map((item) => item.name)).toEqual(['Batteries']);
    expect(next.items).toHaveLength(4);
  });
});

describe('tickedCount', () => {
  it('counts ticked items across categories', () => {
    expect(tickedCount(view())).toBe(2);
  });
});
