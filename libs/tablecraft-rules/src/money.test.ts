import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatMoney, isCents, MAX_CENTS, parseMoney, toCents } from './money';
import { anyCents, c, runs } from './testing';

describe('parseMoney', () => {
  it.each([
    ['0', 0],
    ['5', 500],
    ['12.5', 1250],
    ['12.50', 1250],
    ['12.05', 1205],
    ['.5', 50],
    ['.05', 5],
    ['0.07', 7],
    ['$12.34', 1234],
    ['$ 12.34', 1234],
    ['  12.34  ', 1234],
    ['1,234', 123400],
    ['1,234.56', 123456],
    ['$100,000', 10_000_000],
    ['100000.00', 10_000_000],
    ['0012', 1200],
  ])('reads %j as %i cents', (text, cents) => {
    expect(parseMoney(text)).toEqual({ ok: true, value: cents });
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['$', 'not_money'],
    ['.', 'not_money'],
    ['12.', 'not_money'],
    ['abc', 'not_money'],
    ['1e3', 'not_money'],
    ['12 34', 'not_money'],
    ['1.2.3', 'not_money'],
    ['12.34$', 'not_money'],
    ['١٢', 'not_money'],
    ['-3', 'negative'],
    ['$-3', 'negative'],
    ['$ -5', 'negative'],
    ['$   -5', 'negative'],
    ['$-', 'negative'],
    ['12.345', 'too_many_decimals'],
    ['1,23', 'bad_commas'],
    ['12,34.50', 'bad_commas'],
    ['1,2345', 'bad_commas'],
    [',123', 'bad_commas'],
    ['1.2,3', 'bad_commas'],
    ['0,001', 'bad_commas'],
    ['0,000', 'bad_commas'],
    ['00,001', 'bad_commas'],
    ['$0,500', 'bad_commas'],
    ['100000.01', 'too_large'],
    ['100,000.01', 'too_large'],
    ['1000000', 'too_large'],
    ['99999999999999999999', 'too_large'],
  ])('refuses %j as %s', (text, reason) => {
    expect(parseMoney(text)).toEqual({ ok: false, reason });
  });

  it('reads back exactly what formatMoney wrote, for any amount', async () => {
    await fc.assert(
      fc.property(anyCents(), (amount) => {
        expect(parseMoney(formatMoney(amount))).toEqual({ ok: true, value: amount });
      }),
      runs(),
    );
  });

  it('gives a whole number in range, or a reason, for any text at all', async () => {
    await fc.assert(
      fc.property(fc.string(), (text) => {
        const parsed = parseMoney(text);
        if (parsed.ok) {
          expect(Number.isSafeInteger(parsed.value)).toBe(true);
          expect(parsed.value).toBeGreaterThanOrEqual(0);
          expect(parsed.value).toBeLessThanOrEqual(MAX_CENTS);
        } else {
          expect(parsed.reason).toMatch(/^[a-z_]+$/);
        }
      }),
      runs(),
    );
  });

  it('reads every amount of dollars and cents digit by digit, with no decimal drift', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 99_999 }), fc.integer({ min: 0, max: 99 }), (dollars, cents) => {
        const text = `${dollars}.${cents < 10 ? '0' : ''}${cents}`;
        expect(parseMoney(text)).toEqual({ ok: true, value: dollars * 100 + cents });
      }),
      runs(),
    );
  });
});

describe('formatMoney', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [50, '$0.50'],
    [1250, '$12.50'],
    [123456, '$1,234.56'],
    [MAX_CENTS, '$100,000.00'],
  ])('writes %i cents as %s', (cents, text) => {
    expect(formatMoney(c(cents))).toBe(text);
  });
});

describe('toCents', () => {
  it('accepts whole numbers from 0 to the cap', () => {
    expect(toCents(0)).toEqual({ ok: true, value: 0 });
    expect(toCents(MAX_CENTS)).toEqual({ ok: true, value: MAX_CENTS });
  });

  it.each([
    [12.5, 'not_whole'],
    [Number.NaN, 'not_whole'],
    [Number.POSITIVE_INFINITY, 'not_whole'],
    [-1, 'negative'],
    [-0, 'negative'], // negative zero would print as "-0" and pass a hand-edited log
    [MAX_CENTS + 1, 'too_large'],
  ])('refuses %d as %s', (value, reason) => {
    expect(toCents(value)).toEqual({ ok: false, reason });
  });
});

describe('isCents', () => {
  it.each([0, 1, 12_345, MAX_CENTS])('accepts %d', (value) => {
    expect(isCents(value)).toBe(true);
  });

  it.each([-0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_CENTS + 1, '5', null, undefined])('refuses %s', (value) => {
    expect(isCents(value)).toBe(false);
  });
});
