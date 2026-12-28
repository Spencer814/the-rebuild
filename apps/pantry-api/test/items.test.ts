import { describe, expect, it } from 'vitest';
import { realApi } from './api';
import { CASES } from './cases';
import { STAND_INS } from './faulty';

describe('the item rules, on the real API', () => {
  for (const [name, run] of Object.entries(CASES)) it(name, () => run(realApi()));
});

describe('each stand-in for an old fault fails its case', () => {
  for (const s of STAND_INS) {
    it(`${s.fault}: fails "${s.case}"`, async () => {
      expect(CASES[s.case], `no case named ${s.case}`).toBeDefined();
      await expect(CASES[s.case]!(s.wrap(realApi()))).rejects.toThrow();
    });
  }
});

describe('the suite names every old fault once', () => {
  it('has six stand-ins with six different cases or faults', () => {
    expect(STAND_INS).toHaveLength(6);
    expect(new Set(STAND_INS.map((s) => s.fault)).size).toBe(6);
  });
});
