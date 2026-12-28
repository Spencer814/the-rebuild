import { asCents, MAX_CENTS, sum, type Cents } from './money';
import { percentOf, type Rate } from './percent';

export const MAX_PEOPLE = 20;
export const MAX_ITEMS = 50;

/**
 * Share `total` cents out in proportion to `weights`, by the largest-remainder rule.
 * Everyone first gets the whole cents of their exact share, `floor(total × weight / sum)`. The cents
 * left over go one each to the largest remainders, `(total × weight) mod sum`; equal remainders go to
 * whoever is earlier in the list. Remainders are compared as whole numbers, never as fractions.
 * When every weight is 0 the total is shared evenly.
 *
 * `extra` lists the positions that received a leftover cent. The shares always add up to `total`.
 * Both `total` and each weight must be whole numbers from 0 to MAX_CENTS, so the largest product
 * is 10^14, where whole-number arithmetic is still exact.
 */
export function allocate(total: number, weights: readonly number[]): { shares: number[]; extra: number[] } {
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS;
  if (!whole(total) || weights.length === 0 || !weights.every(whole)) {
    throw new RangeError('allocate needs whole numbers from 0 to MAX_CENTS and at least one weight');
  }
  const weightSum = sum(weights);
  const used = weightSum === 0 ? weights.map(() => 1) : weights;
  const usedSum = weightSum === 0 ? weights.length : weightSum;

  const shares = used.map((weight) => Math.floor((total * weight) / usedSum));
  const remainders = used.map((weight) => (total * weight) % usedSum);
  const left = total - sum(shares);

  const order = used.map((_, index) => index).sort((a, b) => (remainders[b] ?? 0) - (remainders[a] ?? 0) || a - b);
  const extra = order.slice(0, left).sort((a, b) => a - b);
  for (const index of extra) shares[index] = (shares[index] ?? 0) + 1;
  return { shares, extra };
}

export interface Person {
  id: string;
}

export interface BillItem {
  id: string;
  price: Cents;
  /** Ids of the people who share this item. At least one. */
  sharedBy: readonly string[];
}

export type Tax = { kind: 'amount'; amount: Cents } | { kind: 'percent'; rate: Rate };
export type Tip =
  | { kind: 'amount'; amount: Cents }
  | { kind: 'percent'; rate: Rate; of: 'before_tax' | 'after_tax' };

export type BillInput =
  | { mode: 'even'; people: readonly Person[]; subtotal: Cents; tax: Tax; tip: Tip }
  | { mode: 'items'; people: readonly Person[]; items: readonly BillItem[]; tax: Tax; tip: Tip };

/** One person's part of the bill. In an even split only `total` is set. */
export interface Share {
  personId: string;
  items: Cents | null;
  tax: Cents | null;
  tip: Cents | null;
  total: Cents;
}

/** A leftover cent and who received it. `itemId` is set when it came from sharing one item. */
export interface Leftover {
  personId: string;
  part: 'total' | 'item' | 'tax' | 'tip';
  itemId: string | null;
}

export interface Bill {
  subtotal: Cents;
  tax: Cents;
  tip: Cents;
  total: Cents;
  shares: Share[];
  leftovers: Leftover[];
}

export type BillReason =
  | 'no_people'
  | 'too_many_people'
  | 'duplicate_person'
  | 'no_items'
  | 'too_many_items'
  | 'item_without_people'
  | 'unknown_person'
  | 'too_large';

export type BillResult = { ok: true; bill: Bill } | { ok: false; reason: BillReason };

const refused = (reason: BillReason): BillResult => ({ ok: false, reason });

/**
 * Work out a bill. Tax is found and rounded first; the tip is then worked out on the chosen base and
 * rounded; the total is the sum of three whole numbers. Nothing is rounded twice.
 *
 * Even split: the total is shared evenly, leftover cents to people in list order.
 * By item: a shared item's price is shared evenly among its people; tax and tip are shared in
 * proportion to each person's items. A person with no items owes nothing. If every item costs 0,
 * tax and tip are shared evenly among the people who have an item.
 */
export function computeBill(input: BillInput): BillResult {
  const people = input.people;
  if (people.length === 0) return refused('no_people');
  if (people.length > MAX_PEOPLE) return refused('too_many_people');
  const position = new Map(people.map((person, index) => [person.id, index]));
  if (position.size !== people.length) return refused('duplicate_person');

  const leftovers: Leftover[] = [];
  const idAt = (index: number) => people[index]?.id ?? '';
  let itemTotals: number[] | null = null;
  let subtotal: number;

  if (input.mode === 'even') {
    subtotal = input.subtotal;
  } else {
    if (input.items.length === 0) return refused('no_items');
    if (input.items.length > MAX_ITEMS) return refused('too_many_items');
    const totals = people.map(() => 0);
    for (const item of input.items) {
      const sharers = [...new Set(item.sharedBy)];
      if (sharers.length === 0) return refused('item_without_people');
      const places: number[] = [];
      for (const personId of sharers) {
        const place = position.get(personId);
        if (place === undefined) return refused('unknown_person');
        places.push(place);
      }
      // People order, not the order the ids were given in, decides who gets a leftover cent.
      places.sort((a, b) => a - b);
      const { shares, extra } = allocate(item.price, places.map(() => 1));
      places.forEach((place, at) => (totals[place] = (totals[place] ?? 0) + (shares[at] ?? 0)));
      for (const at of extra) leftovers.push({ personId: idAt(places[at] ?? 0), part: 'item', itemId: item.id });
    }
    itemTotals = totals;
    subtotal = sum(input.items.map((item) => item.price));
  }
  if (subtotal > MAX_CENTS) return refused('too_large');

  const tax = input.tax.kind === 'amount' ? input.tax.amount : percentOf(subtotal, input.tax.rate);
  const tipBase = input.tip.kind === 'percent' && input.tip.of === 'after_tax' ? subtotal + tax : subtotal;
  const tip = input.tip.kind === 'amount' ? input.tip.amount : percentOf(tipBase, input.tip.rate);
  const total = subtotal + tax + tip;
  if (total > MAX_CENTS) return refused('too_large');

  let shares: Share[];
  if (itemTotals === null) {
    const split = allocate(total, people.map(() => 1));
    for (const index of split.extra) leftovers.push({ personId: idAt(index), part: 'total', itemId: null });
    shares = people.map((person, index) => ({
      personId: person.id,
      items: null,
      tax: null,
      tip: null,
      total: asCents(split.shares[index] ?? 0),
    }));
  } else {
    const totals = itemTotals;
    // Weights for tax and tip: each person's items. If every item is free, the people who have an item, evenly.
    const hasItem = people.map((person) =>
      input.mode === 'items' && input.items.some((item) => item.sharedBy.includes(person.id)) ? 1 : 0,
    );
    const weights = sum(totals) === 0 ? hasItem : totals;
    const taxSplit = allocate(tax, weights);
    const tipSplit = allocate(tip, weights);
    for (const index of taxSplit.extra) leftovers.push({ personId: idAt(index), part: 'tax', itemId: null });
    for (const index of tipSplit.extra) leftovers.push({ personId: idAt(index), part: 'tip', itemId: null });
    shares = people.map((person, index) => {
      const items = totals[index] ?? 0;
      const taxPart = taxSplit.shares[index] ?? 0;
      const tipPart = tipSplit.shares[index] ?? 0;
      return {
        personId: person.id,
        items: asCents(items),
        tax: asCents(taxPart),
        tip: asCents(tipPart),
        total: asCents(items + taxPart + tipPart),
      };
    });
  }

  return {
    ok: true,
    bill: { subtotal: asCents(subtotal), tax, tip, total: asCents(total), shares, leftovers },
  };
}
