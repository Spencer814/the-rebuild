// TEST CODE ONLY: shared settings and makers for this library's tests.
import * as fc from 'fast-check';
import { MAX_CENTS, toCents, type Cents } from './money';
import { toRate, type Rate } from './percent';

/**
 * Settings for every property test: at least 10,000 generated cases. On failure fast-check prints the
 * seed and path; run again from them with FC_SEED=<seed> (and FC_PATH=<path> to jump to the failing case).
 */
export function runs<T = unknown>(): fc.Parameters<T> {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const settings: fc.Parameters<T> = { numRuns: 10_000, verbose: true };
  if (env['FC_SEED'] !== undefined) settings.seed = Number(env['FC_SEED']);
  if (env['FC_PATH'] !== undefined) settings.path = env['FC_PATH'];
  return settings;
}

/** Cents for a test, from a whole number. Throws on a bad value, so a wrong test fails loudly. */
export function c(value: number): Cents {
  const made = toCents(value);
  if (!made.ok) throw new Error(`Not cents: ${value} (${made.reason})`);
  return made.value;
}

/** A rate for a test, in thousandths of a percent. */
export function r(value: number): Rate {
  const made = toRate(value);
  if (!made.ok) throw new Error(`Not a rate: ${value} (${made.reason})`);
  return made.value;
}

export const anyCents = (max = MAX_CENTS) => fc.integer({ min: 0, max }).map(c);
export const anyRate = (max = 100_000) => fc.integer({ min: 0, max }).map(r);

export function total(values: readonly number[]): number {
  let out = 0;
  for (const value of values) out += value;
  return out;
}
