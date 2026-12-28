import { describe, expect, it } from 'vitest';
import { MAX_LOG_ENTRIES } from './log';
import { MAX_CENTS } from './money';
import { logSchema, StoredBill } from './schemas';

const TODAY = '2026-12-23';
const Log = logSchema(TODAY);
const row = (over: Record<string, unknown> = {}) => ({ id: 'a', date: '2026-12-01', tips: 4505, note: 'Lunch', ...over });
const log = (entries: unknown[], version: unknown = 1) => ({ version, entries });

describe('the stored log', () => {
  it('accepts a good log, an empty log, and an entry at the cap', () => {
    expect(Log.safeParse(log([row(), row({ id: 'b', tips: MAX_CENTS, note: '' })])).success).toBe(true);
    expect(Log.safeParse(log([])).success).toBe(true);
  });

  it.each([
    ['tips as a decimal', log([row({ tips: 45.05 })])],
    ['tips as text', log([row({ tips: '4505' })])],
    ['negative tips', log([row({ tips: -1 })])],
    ['tips over the cap', log([row({ tips: MAX_CENTS + 1 })])],
    ['a date after today', log([row({ date: '2026-12-24' })])],
    ['a date before 2000', log([row({ date: '1999-12-31' })])],
    ['a date that does not exist', log([row({ date: '2026-02-30' })])],
    ['a note over 80 characters', log([row({ note: 'x'.repeat(81) })])],
    ['an empty id', log([row({ id: '' })])],
    ['a field nobody defined', log([row({ extra: true })])],
    ['a missing field', log([{ id: 'a', date: '2026-12-01', tips: 1 }])],
    ['the same id twice', log([row(), row()])],
    ['another version', log([row()], 2)],
    ['more entries than the limit', log(Array.from({ length: MAX_LOG_ENTRIES + 1 }, (_, index) => row({ id: `e${index}` })))],
    ['a top-level field nobody defined', { ...log([]), extra: 1 }],
    ['a list in place of the log', [row()]],
    ['nothing', null],
  ])('refuses %s', (_, value) => {
    expect(Log.safeParse(value).success).toBe(false);
  });

  it('takes today from the caller, so the same file can be good one day and not the day before', () => {
    const file = log([row({ date: '2026-12-23' })]);
    expect(logSchema('2026-12-23').safeParse(file).success).toBe(true);
    expect(logSchema('2026-12-22').safeParse(file).success).toBe(false);
  });
});

describe('the stored bill form', () => {
  const bill = (over: Record<string, unknown> = {}) => ({
    version: 1,
    mode: 'items',
    subtotal: '',
    peopleCount: 2,
    people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: '' }],
    items: [{ id: 'i1', name: 'Pizza', price: '20.00', sharedBy: ['p1', 'p2'] }],
    tax: { kind: 'percent', text: '8.875' },
    tip: { kind: 'percent_before_tax', text: '20' },
    ...over,
  });

  it('accepts the form as typed, including text the rules would refuse', () => {
    expect(StoredBill.safeParse(bill()).success).toBe(true);
    expect(StoredBill.safeParse(bill({ subtotal: 'abc' })).success).toBe(true);
  });

  it.each([
    ['another version', bill({ version: 2 })],
    ['an unknown mode', bill({ mode: 'weird' })],
    ['a price as a number', bill({ items: [{ id: 'i1', name: 'Pizza', price: 20, sharedBy: [] }] })],
    ['no people count', bill({ peopleCount: 0 })],
    ['21 people', bill({ people: Array.from({ length: 21 }, (_, index) => ({ id: `p${index}`, name: '' })) })],
    ['51 items', bill({ items: Array.from({ length: 51 }, (_, index) => ({ id: `i${index}`, name: '', price: '', sharedBy: [] })) })],
    ['a name over 40 characters', bill({ people: [{ id: 'p1', name: 'x'.repeat(41) }] })],
    ['an unknown tip kind', bill({ tip: { kind: 'percent', text: '20' } })],
    ['a field nobody defined', bill({ extra: 1 })],
  ])('refuses %s', (_, value) => {
    expect(StoredBill.safeParse(value).success).toBe(false);
  });
});
