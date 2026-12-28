import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_CENTS } from './money';
import { oldMealCharges, oldMealSplit } from './old-formulas';
import { allocate, computeBill, MAX_ITEMS, MAX_PEOPLE, type Bill, type BillInput, type BillItem, type Person } from './split';
import { anyCents, anyRate, c, r, runs, total } from './testing';

const people = (count: number): Person[] => Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}` }));

function bill(input: BillInput): Bill {
  const result = computeBill(input);
  if (!result.ok) throw new Error(`computeBill refused: ${result.reason}`);
  return result.bill;
}

/** The checks the old apps fail. Each takes plain cents, so it can be run on the real rules and on a stand-in. */
const sharesAddUp = (shares: readonly number[], billTotal: number) => total(shares) === billTotal;
const partsAddUp = (subtotal: number, tip: number, billTotal: number) => subtotal + tip === billTotal;

describe('allocate', () => {
  it('gives everyone the whole cents, then one leftover cent each to the largest remainders', () => {
    // 100 in proportion 1:1:1 is 33.33 each; one cent is left and all remainders tie, so the first gets it.
    expect(allocate(100, [1, 1, 1])).toEqual({ shares: [34, 33, 33], extra: [0] });
    // 10 in proportion 1:2:4 is 1.43, 2.86, 5.71: whole cents 1, 2, 5, and two left for the largest remainders.
    expect(allocate(10, [1, 2, 4])).toEqual({ shares: [1, 3, 6], extra: [1, 2] });
  });

  it('gives a tie to whoever is earlier in the list', () => {
    expect(allocate(1, [5, 5])).toEqual({ shares: [1, 0], extra: [0] });
    expect(allocate(3, [1, 1, 1, 1])).toEqual({ shares: [1, 1, 1, 0], extra: [0, 1, 2] });
  });

  it('gives nothing to a weight of 0, and shares evenly when every weight is 0', () => {
    expect(allocate(101, [0, 7, 0, 7])).toEqual({ shares: [0, 51, 0, 50], extra: [1] });
    expect(allocate(5, [0, 0])).toEqual({ shares: [3, 2], extra: [0] });
  });

  it('is exact at the cap, where the product is 10^14', () => {
    const { shares } = allocate(MAX_CENTS, [MAX_CENTS, MAX_CENTS - 1, 1]);
    expect(total(shares)).toBe(MAX_CENTS);
    // Exact shares are 5,000,000 for each of the first two (less a fraction) and under a cent for the third.
    expect(shares).toEqual([5_000_000, 5_000_000, 0]);
    expect(allocate(MAX_CENTS, [MAX_CENTS])).toEqual({ shares: [MAX_CENTS], extra: [] });
    expect(total(allocate(MAX_CENTS, Array.from({ length: MAX_PEOPLE }, () => MAX_CENTS)).shares)).toBe(MAX_CENTS);
  });

  it.each([
    [-1, [1]],
    [1.5, [1]],
    [MAX_CENTS + 1, [1]],
    [10, []],
    [10, [-1, 2]],
    [10, [0.5, 2]],
    [10, [MAX_CENTS + 1]],
    [Number.NaN, [1]],
  ])('refuses total %d with weights %j', (amount, weights) => {
    expect(() => allocate(amount, weights)).toThrow(RangeError);
  });

  const weightsArb = fc.array(fc.integer({ min: 0, max: MAX_CENTS }), { minLength: 1, maxLength: MAX_PEOPLE });

  it('always adds up to the total, in whole cents that are never negative', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_CENTS }), weightsArb, (amount, weights) => {
        const { shares } = allocate(amount, weights);
        expect(total(shares)).toBe(amount);
        for (const share of shares) {
          expect(Number.isSafeInteger(share)).toBe(true);
          expect(share).toBeGreaterThanOrEqual(0);
        }
      }),
      runs(),
    );
  });

  it('keeps every share within one cent of its exact value', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_CENTS }), weightsArb, (amount, weights) => {
        const weightSum = total(weights);
        fc.pre(weightSum > 0);
        const { shares } = allocate(amount, weights);
        shares.forEach((share, index) => {
          // |share × sum − total × weight| < sum, in whole numbers: under one cent from exact.
          const exactTimesSum = amount * (weights[index] ?? 0);
          expect(Math.abs(share * weightSum - exactTimesSum)).toBeLessThan(weightSum);
        });
      }),
      runs(),
    );
  });

  it('when the order changes, moves only leftover cents: nobody\'s share changes by more than one', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_CENTS }), weightsArb, (amount, weights) => {
        const forward = allocate(amount, weights).shares;
        const backward = allocate(amount, [...weights].reverse()).shares.reverse();
        forward.forEach((share, index) => expect(Math.abs(share - (backward[index] ?? 0))).toBeLessThanOrEqual(1));
      }),
      runs(),
    );
  });
});

describe('computeBill, even split', () => {
  // The 2016 meal: one $10 dish, 10% tax, then 20% tip on the taxed amount.
  const meal = (diners: number): BillInput => ({
    mode: 'even',
    people: people(diners),
    subtotal: c(1000),
    tax: { kind: 'percent', rate: r(10_000) },
    tip: { kind: 'percent', rate: r(20_000), of: 'after_tax' },
  });

  it('finds tax first, then the tip on the chosen base, and adds three whole numbers', () => {
    const out = bill(meal(1));
    expect([out.subtotal, out.tax, out.tip, out.total]).toEqual([1000, 100, 220, 1320]);
    const beforeTax = bill({ ...meal(1), tip: { kind: 'percent', rate: r(20_000), of: 'before_tax' } });
    expect([beforeTax.tax, beforeTax.tip, beforeTax.total]).toEqual([100, 200, 1300]);
  });

  it('splits $13.20 among 7 so that the shares add up to $13.20, where the old sum gave $13.23', () => {
    const out = bill(meal(7));
    const shares = out.shares.map((share) => share.total);
    expect(shares).toEqual([189, 189, 189, 189, 188, 188, 188]);
    expect(sharesAddUp(shares, out.total)).toBe(true);
    expect(out.leftovers.map((leftover) => leftover.personId)).toEqual(['p1', 'p2', 'p3', 'p4']);

    // The stand-in fails the same check: 7 × $1.89 is $13.23 against a total of $13.20.
    const old = oldMealSplit(1, 7);
    expect(old).toEqual({ total: 1320, each: 189 });
    expect(sharesAddUp(Array.from({ length: 7 }, () => old.each), old.total)).toBe(false);
  });

  it('splits $13.20 among 16 into eight 83s and eight 82s, where the old sum showed 82 for all', () => {
    const out = bill(meal(16));
    const shares = out.shares.map((share) => share.total);
    expect(shares).toEqual([...Array.from({ length: 8 }, () => 83), ...Array.from({ length: 8 }, () => 82)]);
    expect(sharesAddUp(shares, out.total)).toBe(true);

    // The stand-in holds 0.825 as a decimal that sits just under the half cent, shows 0.82, and comes up 8 cents short.
    const old = oldMealSplit(1, 16);
    expect(old).toEqual({ total: 1320, each: 82 });
    expect(sharesAddUp(Array.from({ length: 16 }, () => old.each), old.total)).toBe(false);
  });

  it('shows a subtotal, tip and total that add up, where the old sum showed $35.15 + $5.27 beside $40.43', () => {
    // $32.40, 8.5% tax, 15% tip on the taxed amount.
    const out = bill({
      mode: 'even',
      people: people(1),
      subtotal: c(3240),
      tax: { kind: 'percent', rate: r(8500) },
      tip: { kind: 'percent', rate: r(15_000), of: 'after_tax' },
    });
    expect([out.subtotal + out.tax, out.tip, out.total]).toEqual([3515, 527, 4042]);
    expect(partsAddUp(out.subtotal + out.tax, out.tip, out.total)).toBe(true);

    const old = oldMealCharges(32.4, 8.5, 15);
    expect(old).toEqual({ subtotal: 3515, tip: 527, total: 4043 });
    expect(partsAddUp(old.subtotal, old.tip, old.total)).toBe(false);
  });

  it('takes tax and tip as amounts too', () => {
    const out = bill({ mode: 'even', people: people(3), subtotal: c(5000), tax: { kind: 'amount', amount: c(413) }, tip: { kind: 'amount', amount: c(900) } });
    expect(out.total).toBe(6313);
    expect(out.shares.map((share) => share.total)).toEqual([2105, 2104, 2104]);
    expect(out.shares[0]).toEqual({ personId: 'p1', items: null, tax: null, tip: null, total: 2105 });
  });

  it('works at the cap and refuses one cent over it', () => {
    const atCap = bill({ mode: 'even', people: people(MAX_PEOPLE), subtotal: c(MAX_CENTS), tax: { kind: 'amount', amount: c(0) }, tip: { kind: 'amount', amount: c(0) } });
    expect(total(atCap.shares.map((share) => share.total))).toBe(MAX_CENTS);
    const over = computeBill({ mode: 'even', people: people(2), subtotal: c(MAX_CENTS), tax: { kind: 'amount', amount: c(1) }, tip: { kind: 'amount', amount: c(0) } });
    expect(over).toEqual({ ok: false, reason: 'too_large' });
  });

  it.each([
    [0, 'no_people'],
    [MAX_PEOPLE + 1, 'too_many_people'],
  ])('refuses %i people as %s', (count, reason) => {
    expect(computeBill(meal(count))).toEqual({ ok: false, reason });
  });

  it('refuses the same person twice', () => {
    expect(computeBill({ ...meal(1), people: [{ id: 'a' }, { id: 'a' }] })).toEqual({ ok: false, reason: 'duplicate_person' });
  });

  const evenArb = fc.record({
    count: fc.integer({ min: 1, max: MAX_PEOPLE }),
    subtotal: anyCents(4_000_000),
    taxRate: anyRate(25_000),
    tipRate: anyRate(50_000),
    of: fc.constantFrom('before_tax' as const, 'after_tax' as const),
  });
  const evenInput = (v: { count: number; subtotal: ReturnType<typeof c>; taxRate: ReturnType<typeof r>; tipRate: ReturnType<typeof r>; of: 'before_tax' | 'after_tax' }): BillInput => ({
    mode: 'even',
    people: people(v.count),
    subtotal: v.subtotal,
    tax: { kind: 'percent', rate: v.taxRate },
    tip: { kind: 'percent', rate: v.tipRate, of: v.of },
  });

  it('for any bill: the shares add up to the total, the parts add up, and no two people differ by more than a cent', async () => {
    await fc.assert(
      fc.property(evenArb, (v) => {
        const out = bill(evenInput(v));
        const shares = out.shares.map((share) => share.total);
        expect(sharesAddUp(shares, out.total)).toBe(true);
        expect(out.subtotal + out.tax + out.tip).toBe(out.total);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
        expect(shares.every((share) => Number.isSafeInteger(share) && share >= 0)).toBe(true);
        expect(out.leftovers.length).toBe(out.total % v.count);
      }),
      runs(),
    );
  });

  it('for any bill: adding a person never raises anyone else\'s share', async () => {
    await fc.assert(
      fc.property(evenArb, (v) => {
        fc.pre(v.count < MAX_PEOPLE);
        const before = bill(evenInput(v)).shares.map((share) => share.total);
        const after = bill(evenInput({ ...v, count: v.count + 1 })).shares.map((share) => share.total);
        before.forEach((share, index) => expect(after[index]).toBeLessThanOrEqual(share));
      }),
      runs(),
    );
  });
});

describe('computeBill, by item', () => {
  const three = people(3);

  it('shares an item evenly among its people, and tax and tip in proportion to each person\'s items', () => {
    const out = bill({
      mode: 'items',
      people: three,
      items: [
        { id: 'pizza', price: c(2000), sharedBy: ['p1', 'p2', 'p3'] }, // 667, 667, 666
        { id: 'salad', price: c(900), sharedBy: ['p2'] },
        { id: 'soda', price: c(300), sharedBy: ['p3', 'p1'] }, // 150 each; people order decides, not the order given
      ],
      tax: { kind: 'amount', amount: c(256) },
      tip: { kind: 'percent', rate: r(20_000), of: 'before_tax' },
    });
    expect(out.subtotal).toBe(3200);
    expect(out.tip).toBe(640);
    expect(out.shares.map((share) => share.items)).toEqual([817, 1567, 816]);
    // Tax 256 by 817:1567:816 of 3200 is 65.36, 125.36, 65.28: whole cents 65, 125, 65 and one left; p1 and p2 tie, so p1 gets it.
    expect(out.shares.map((share) => share.tax)).toEqual([66, 125, 65]);
    // Tip 640 is 163.4, 313.4, 163.2: whole cents 163, 313, 163 and one left; the same tie, so p1 again.
    expect(out.shares.map((share) => share.tip)).toEqual([164, 313, 163]);
    expect(out.shares.map((share) => share.total)).toEqual([1047, 2005, 1044]);
    expect(total(out.shares.map((share) => share.total))).toBe(out.total);
    expect(out.leftovers).toEqual([
      { personId: 'p1', part: 'item', itemId: 'pizza' },
      { personId: 'p2', part: 'item', itemId: 'pizza' },
      { personId: 'p1', part: 'tax', itemId: null },
      { personId: 'p1', part: 'tip', itemId: null },
    ]);
  });

  it('charges a person with no items nothing, tax and tip included', () => {
    const out = bill({
      mode: 'items',
      people: three,
      items: [{ id: 'steak', price: c(3333), sharedBy: ['p1', 'p3'] }],
      tax: { kind: 'amount', amount: c(301) },
      tip: { kind: 'amount', amount: c(667) },
    });
    expect(out.shares[1]).toEqual({ personId: 'p2', items: 0, tax: 0, tip: 0, total: 0 });
    expect(total(out.shares.map((share) => share.total))).toBe(out.total);
  });

  it('shares tax and tip evenly among the people who have an item when every item is free', () => {
    const out = bill({
      mode: 'items',
      people: three,
      items: [{ id: 'water', price: c(0), sharedBy: ['p1', 'p3'] }],
      tax: { kind: 'amount', amount: c(0) },
      tip: { kind: 'amount', amount: c(501) },
    });
    expect(out.shares.map((share) => share.tip)).toEqual([251, 0, 250]);
  });

  it('counts a person once when an item names them twice', () => {
    const out = bill({
      mode: 'items',
      people: three,
      items: [{ id: 'cake', price: c(1000), sharedBy: ['p1', 'p1', 'p2'] }],
      tax: { kind: 'amount', amount: c(0) },
      tip: { kind: 'amount', amount: c(0) },
    });
    expect(out.shares.map((share) => share.items)).toEqual([500, 500, 0]);
  });

  const none = { tax: { kind: 'amount', amount: c(0) }, tip: { kind: 'amount', amount: c(0) } } as const;

  it.each([
    ['no_items', []],
    ['item_without_people', [{ id: 'a', price: c(100), sharedBy: [] }]],
    ['unknown_person', [{ id: 'a', price: c(100), sharedBy: ['p1', 'nobody'] }]],
    ['too_many_items', Array.from({ length: MAX_ITEMS + 1 }, (_, index) => ({ id: `i${index}`, price: c(1), sharedBy: ['p1'] }))],
    ['too_large', [{ id: 'a', price: c(MAX_CENTS), sharedBy: ['p1'] }, { id: 'b', price: c(1), sharedBy: ['p2'] }]],
  ] as [string, BillItem[]][])('refuses a bill as %s', (reason, items) => {
    expect(computeBill({ mode: 'items', people: three, items, ...none })).toEqual({ ok: false, reason });
  });

  /** People, then items that each belong to at least one of them, with a subtotal that stays under the cap. */
  const itemsArb = fc.integer({ min: 1, max: MAX_PEOPLE }).chain((count) => {
    const ids = people(count).map((person) => person.id);
    return fc.record({
      count: fc.constant(count),
      items: fc.array(
        fc.record({ price: anyCents(100_000), sharedBy: fc.subarray(ids, { minLength: 1 }) }),
        { minLength: 1, maxLength: MAX_ITEMS },
      ),
      taxRate: anyRate(25_000),
      tipRate: anyRate(50_000),
      of: fc.constantFrom('before_tax' as const, 'after_tax' as const),
    });
  });
  type ItemsCase = { count: number; items: { price: ReturnType<typeof c>; sharedBy: string[] }[]; taxRate: ReturnType<typeof r>; tipRate: ReturnType<typeof r>; of: 'before_tax' | 'after_tax' };
  const itemsInput = (v: ItemsCase, order: readonly number[] = v.items.map((_, index) => index)): BillInput => ({
    mode: 'items',
    people: people(v.count),
    items: order.map((index) => ({ id: `i${index}`, price: v.items[index]?.price ?? c(0), sharedBy: v.items[index]?.sharedBy ?? [] })),
    tax: { kind: 'percent', rate: v.taxRate },
    tip: { kind: 'percent', rate: v.tipRate, of: v.of },
  });

  // The checks below are the same as expect(got).toBe(want), written as plain comparisons. A case holds up to 20
  // people with five checks each, so 10,000 cases make up to about a million of them. With expect() this test took
  // 6.6 s on GitHub's runner (limit 5 s); the other properties over the same generator took 0.8 to 1.4 s there.
  const same = (what: string, got: unknown, want: unknown): void => {
    if (!Object.is(got, want)) throw new Error(`${what}: got ${String(got)}, wanted ${String(want)}`);
  };

  it('for any bill: every row and every column adds up, to the cent', async () => {
    await fc.assert(
      fc.property(itemsArb, (v) => {
        const out = bill(itemsInput(v));
        const column = (pick: (share: Bill['shares'][number]) => number | null) => total(out.shares.map((share) => pick(share) ?? 0));
        same('the items column', column((share) => share.items), out.subtotal);
        same('the tax column', column((share) => share.tax), out.tax);
        same('the tip column', column((share) => share.tip), out.tip);
        same('the total column', column((share) => share.total), out.total);
        same('subtotal, tax and tip against the total', out.subtotal + out.tax + out.tip, out.total);
        for (const share of out.shares) {
          same('a row against its total', (share.items ?? 0) + (share.tax ?? 0) + (share.tip ?? 0), share.total);
          for (const part of [share.items, share.tax, share.tip, share.total]) {
            same('a part is a whole number of cents and not negative', Number.isSafeInteger(part) && (part ?? 0) >= 0, true);
          }
        }
      }),
      runs(),
    );
  });

  it('for any bill: a person with no items owes nothing', async () => {
    await fc.assert(
      fc.property(itemsArb, (v) => {
        const out = bill(itemsInput(v));
        const named = new Set(v.items.flatMap((item) => item.sharedBy));
        for (const share of out.shares) {
          if (!named.has(share.personId)) expect(share.total).toBe(0);
        }
      }),
      runs(),
    );
  });

  it('for any bill: the order the items are entered in changes nobody\'s share', async () => {
    await fc.assert(
      fc.property(itemsArb, (v) => {
        const reversed = v.items.map((_, index) => v.items.length - 1 - index);
        expect(bill(itemsInput(v, reversed)).shares).toEqual(bill(itemsInput(v)).shares);
      }),
      runs(),
    );
  });
});
