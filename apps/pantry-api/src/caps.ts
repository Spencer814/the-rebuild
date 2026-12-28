/** Limits that belong to the Worker, not to the contract. All counts are per UTC day unless said otherwise. */
export const CAPS = {
  /** New lists, all visitors. */
  listsPerDay: 500,
  /** Database rows written by changes, all visitors. D1's Free allowance is 100,000; the rest is left for indexes, cleanup and migrations. */
  rowsPerDay: 60_000,
  /** Most rows one daily cleanup run may delete. */
  cleanupRows: 20_000,
  /** The rate limiter's period in seconds (the binding offers 10 or 60). */
  ratePeriod: 60,
} as const;

/** Days as 'YYYY-MM-DD' in UTC. */
export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function dayMinus(day: string, days: number): string {
  return dayOf(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000);
}

/** Whole seconds from `ms` until the next UTC midnight, at least 1. */
export function secondsToMidnight(ms: number): number {
  const next = Date.parse(`${dayOf(ms)}T00:00:00Z`) + 86_400_000;
  return Math.max(1, Math.ceil((next - ms) / 1000));
}
