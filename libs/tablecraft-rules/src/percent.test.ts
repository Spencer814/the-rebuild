import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_CENTS } from './money';
import { formatPercent, MAX_RATE, parsePercent, percentOf } from './percent';
import { anyCents, anyRate, c, r, runs } from './testing';

describe('parsePercent', () => {
  it.each([
    ['0', 0],
    ['20', 20_000],
    ['20%', 20_000],
    ['8.875', 8875],
    ['8.875 %', 8875],
    ['8.5', 8500],
    ['.5', 500],
    ['100', 100_000],
    ['007', 7000],
  ])('reads %j as %i', (text, rate) => {
    expect(parsePercent(text)).toEqual({ ok: true, value: rate });
  });

  it.each([
    ['', 'empty'],
    ['%', 'not_percent'],
    ['.', 'not_percent'],
    ['abc', 'not_percent'],
    ['1e1', 'not_percent'],
    ['1,5', 'not_percent'],
    ['-5', 'negative'],
    ['8.8755', 'too_many_decimals'],
    ['100.001', 'too_large'],
    ['101', 'too_large'],
    ['1000', 'too_large'],
  ])('refuses %j as %s', (text, reason) => {
    expect(parsePercent(text)).toEqual({ ok: false, reason });
  });

  it('reads back exactly what formatPercent wrote, for any rate', async () => {
    await fc.assert(
      fc.property(anyRate(), (rate) => {
        expect(parsePercent(formatPercent(rate))).toEqual({ ok: true, value: rate });
      }),
      runs(),
    );
  });
});

describe('formatPercent', () => {
  it.each([
    [0, '0%'],
    [20_000, '20%'],
    [8875, '8.875%'],
    [8500, '8.5%'],
    [50, '0.05%'],
    [MAX_RATE, '100%'],
  ])('writes %i as %s', (rate, text) => {
    expect(formatPercent(r(rate))).toBe(text);
  });
});

describe('percentOf', () => {
  it.each([
    // amount, rate, cents
    [1000, 10_000, 100],
    [1100, 20_000, 220],
    [3240, 8500, 275], // 275.4 rounds down
    [3515, 15_000, 527], // 527.25 rounds down
    [1, 50_000, 1], // exactly half a cent rounds up
    [3, 50_000, 2], // 1.5 rounds up
    [1, 49_999, 0], // just under half rounds down
    [999, 0, 0],
    [0, 100_000, 0],
    [MAX_CENTS, 100_000, MAX_CENTS],
    [MAX_CENTS, 8875, 887_500],
  ])('%i cents at rate %i is %i cents', (amount, rate, cents) => {
    expect(percentOf(c(amount), r(rate))).toBe(cents);
  });

  it('is a whole number within half a cent of the exact value, for any amount and rate', async () => {
    await fc.assert(
      fc.property(anyCents(), anyRate(), (amount, rate) => {
        const part = percentOf(amount, rate);
        expect(Number.isSafeInteger(part)).toBe(true);
        // |part × 100000 − amount × rate| ≤ 50000, all in whole numbers.
        const exactTimesWhole = amount * rate;
        expect(Math.abs(part * 100_000 - exactTimesWhole)).toBeLessThanOrEqual(50_000);
      }),
      runs(),
    );
  });

  it('never goes down when the amount or the rate goes up', async () => {
    await fc.assert(
      fc.property(anyCents(MAX_CENTS - 1), anyRate(MAX_RATE - 1), (amount, rate) => {
        expect(percentOf(c(amount + 1), rate)).toBeGreaterThanOrEqual(percentOf(amount, rate));
        expect(percentOf(amount, r(rate + 1))).toBeGreaterThanOrEqual(percentOf(amount, rate));
      }),
      runs(),
    );
  });
});

describe('percentOf, given an amount it should not be given', () => {
  it.each([[-1], [-0], [Number.NaN], [Number.POSITIVE_INFINITY], [1.5], [2 * MAX_CENTS + 1], [Number.MAX_SAFE_INTEGER + 2]])(
    'throws for %d',
    (amount) => {
      expect(() => percentOf(amount, r(10_000))).toThrow(RangeError);
    },
  );

  it('accepts zero and twice MAX_CENTS, the largest a bill after tax can be', () => {
    expect(percentOf(0, r(10_000))).toBe(0);
    expect(percentOf(2 * MAX_CENTS, r(100_000))).toBe(2 * MAX_CENTS);
  });
});
