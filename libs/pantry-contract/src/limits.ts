/** Limits both sides enforce. The Worker is the authority; the page uses the same numbers to explain them. */
export const LIMITS = {
  nameMax: 80,
  noteMax: 200,
  itemsPerList: 200,
  categoriesPerList: 20,
  bodyBytes: 4096,
  /** The order route carries up to `itemsPerList` ids of 36 characters each (about 7.9 KB), so it has a larger body limit. */
  orderBodyBytes: 8192,
  /** Days a list is kept after it was last used. */
  keepDays: 30,
} as const;

/** Text as it is stored: Unicode-normalized, with leading and trailing space removed. */
export function clean(text: string): string {
  return text.normalize('NFC').trim();
}

/** Length as the limits count it: Unicode code points, so one emoji is not counted as two. */
export function textLength(text: string): number {
  let n = 0;
  for (const _ of text) n += 1;
  return n;
}
