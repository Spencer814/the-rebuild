import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { csvCell, isLogDate, isRealDate, logTotals, newestFirst, toCsv, type LogEntry } from './log';
import { oldTipLog } from './old-formulas';
import { anyCents, c, runs, total } from './testing';

const entry = (id: string, date: string, tips: number, note = ''): LogEntry => ({ id, date, tips: c(tips), note });

/** The check the old earnings page fails: the total equals the sum of the amounts shown. */
const totalMatchesRows = (rows: readonly number[], shownTotal: number) => total(rows) === shownTotal;

describe('logTotals', () => {
  it('gives a total that equals the sum of the rows shown, where the old sum showed $4.54 + $4.54 as $9.07', () => {
    const out = logTotals([entry('a', '2026-12-01', 454), entry('b', '2026-12-02', 454)]);
    expect(out).toEqual({ total: 908, days: 2, average: 454 });
    expect(totalMatchesRows([454, 454], out.total)).toBe(true);

    // The stand-in: two $21 meals, 8% tax, 20% tip. Each tip is 4.536 and shows as $4.54; the unrounded sum shows as $9.07.
    const meal = { base: 21, taxPercent: 8, tipPercent: 20 };
    const old = oldTipLog([meal, meal]);
    expect(old).toEqual({ tips: [454, 454], total: 907 });
    expect(totalMatchesRows(old.tips, old.total)).toBe(false);
  });

  it('rounds the average half up to the cent', () => {
    expect(logTotals([entry('a', '2026-12-01', 100), entry('b', '2026-12-02', 101)]).average).toBe(101); // 100.5
    expect(logTotals([entry('a', '2026-12-01', 100), entry('b', '2026-12-02', 100), entry('c', '2026-12-03', 101)]).average).toBe(100); // 100.33
  });

  it('has no average for an empty log', () => {
    expect(logTotals([])).toEqual({ total: 0, days: 0, average: null });
  });

  it('for any log: the total is the exact sum, and the average lies between the smallest and largest entry', async () => {
    await fc.assert(
      fc.property(fc.array(anyCents(), { minLength: 1, maxLength: 200 }), (tips) => {
        const out = logTotals(tips.map((amount, index) => entry(`e${index}`, '2026-01-01', amount)));
        expect(out.total).toBe(total(tips));
        expect(Number.isSafeInteger(out.total)).toBe(true);
        expect(out.average).toBeGreaterThanOrEqual(Math.min(...tips));
        expect(out.average).toBeLessThanOrEqual(Math.max(...tips));
        // Within half a cent of exact: |average × days − total| × 2 ≤ days.
        expect(Math.abs((out.average ?? 0) * out.days - out.total) * 2).toBeLessThanOrEqual(out.days);
      }),
      runs(),
    );
  });
});

describe('dates', () => {
  it.each([
    ['2024-02-29', true],
    ['2000-02-29', true],
    ['2023-02-29', false],
    ['1900-02-29', false],
    ['2026-04-30', true],
    ['2026-04-31', false],
    ['2026-13-01', false],
    ['2026-00-10', false],
    ['2026-01-00', false],
    ['2026-4-1', false],
    ['2026-04-01T00:00', false],
    ['', false],
  ])('isRealDate(%j) is %s', (text, real) => {
    expect(isRealDate(text)).toBe(real);
  });

  it('accepts log dates from 2000-01-01 to today, where today is passed in', () => {
    const today = '2026-12-23';
    expect(isLogDate('2000-01-01', today)).toBe(true);
    expect(isLogDate(today, today)).toBe(true);
    expect(isLogDate('1999-12-31', today)).toBe(false);
    expect(isLogDate('2026-12-24', today)).toBe(false);
    expect(isLogDate('2026-12-23', 'not a date')).toBe(false);
  });
});

describe('newestFirst', () => {
  it('sorts by date, newest first, and keeps same-day entries in the order they were added', () => {
    const log = [entry('a', '2026-12-01', 1), entry('b', '2026-12-03', 2), entry('c', '2026-12-01', 3), entry('d', '2026-12-02', 4)];
    expect(newestFirst(log).map((each) => each.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(log.map((each) => each.id)).toEqual(['a', 'b', 'c', 'd']); // the list given is not changed
  });
});

describe('CSV', () => {
  it.each([
    ['Lunch shift', 'Lunch shift'],
    ['a,b', '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ['two\nlines', '"two\nlines"'],
    ['=SUM(A1)', "'=SUM(A1)"],
    ['+1', "'+1"],
    ['-5', "'-5"],
    ['@home', "'@home"],
    ['=1,2', '"\'=1,2"'],
    ['', ''],
  ])('writes the note %j as %j', (note, cell) => {
    expect(csvCell(note)).toBe(cell);
  });

  it('writes tips from whole cents, one line per entry', () => {
    const file = toCsv([entry('a', '2026-12-01', 4505, 'Lunch'), entry('b', '2026-12-02', 7, 'a,b'), entry('c', '2026-12-03', 120000)]);
    expect(file).toBe('Date,Tips,Note\r\n2026-12-01,45.05,Lunch\r\n2026-12-02,0.07,"a,b"\r\n2026-12-03,1200.00,\r\n');
  });
});
