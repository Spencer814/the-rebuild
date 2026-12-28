import { asCents, MAX_CENTS, sum, type Cents } from './money';

/** One day's tips in the earnings log. */
export interface LogEntry {
  id: string;
  /** YYYY-MM-DD, the device's local date. */
  date: string;
  tips: Cents;
  note: string;
}

export const MAX_LOG_ENTRIES = 2000;
export const MAX_NOTE = 80;
export const FIRST_DATE = '2000-01-01';

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** True for a real calendar date written YYYY-MM-DD. Worked out with whole numbers; no clock, no time zone. */
export function isRealDate(text: string): boolean {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (found === null) return false;
  const year = Number(found[1]);
  const month = Number(found[2]);
  const day = Number(found[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = month === 2 && leap ? 29 : (DAYS[month - 1] ?? 0);
  return day <= days;
}

/** A date the log accepts: real, not before 2000, not after `today`. Dates in this form sort as text. */
export function isLogDate(text: string, today: string): boolean {
  return isRealDate(text) && isRealDate(today) && text >= FIRST_DATE && text <= today;
}

export interface LogTotals {
  /** The sum of the stored cents. It is a plain number because a long log can pass MAX_CENTS. */
  total: number;
  days: number;
  /** The total divided by the number of entries, rounded half up to the cent; null for an empty log. */
  average: Cents | null;
}

/** Total, count and average. The total is the sum of the cents shown for each entry, to the cent. */
export function logTotals(entries: readonly LogEntry[]): LogTotals {
  const total = sum(entries.map((entry) => entry.tips));
  const days = entries.length;
  if (days === 0) return { total, days, average: null };
  // Half up without a fraction: floor((2 × total + days) / (2 × days)). An average never passes the largest entry.
  const average = Math.floor((2 * total + days) / (2 * days));
  return { total, days, average: asCents(Math.min(average, MAX_CENTS)) };
}

/** Newest first; entries on the same date keep the order they were added in. */
export function newestFirst(entries: readonly LogEntry[]): LogEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (a.entry.date < b.entry.date ? 1 : a.entry.date > b.entry.date ? -1 : a.index - b.index))
    .map(({ entry }) => entry);
}

/** A cell for a CSV file. A leading apostrophe stops a spreadsheet from running a note as a formula. */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The log as a CSV file: Date, Tips (as dollars and cents, written from whole cents), Note. */
export function toCsv(entries: readonly LogEntry[]): string {
  const rows = entries.map((entry) => {
    const dollars = Math.floor(entry.tips / 100);
    const rest = entry.tips % 100;
    return [entry.date, `${dollars}.${rest < 10 ? '0' : ''}${rest}`, csvCell(entry.note)].join(',');
  });
  return ['Date,Tips,Note', ...rows].join('\r\n') + '\r\n';
}
