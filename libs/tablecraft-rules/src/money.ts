// Money is a whole number of cents. A dollar amount is never held as a decimal number anywhere in this
// library: text is read digit by digit into cents, and cents are written back out by whole-number steps.

declare const centsBrand: unique symbol;
/** A whole number of cents from 0 to MAX_CENTS. Only this library makes one, and only after checking it. */
export type Cents = number & { readonly [centsBrand]: true };

/** The largest amount the rules accept: $100,000.00. It bounds every amount, subtotal and total. */
export const MAX_CENTS = 10_000_000;

export type Parsed<T, R extends string> = { ok: true; value: T } | { ok: false; reason: R };

export type MoneyReason = 'empty' | 'negative' | 'too_many_decimals' | 'bad_commas' | 'not_money' | 'too_large';

/** For this library's own results, which are whole and in range by construction. Not exported from index.ts. */
export function asCents(value: number): Cents {
  return value as Cents;
}

export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0) && value >= 0 && value <= MAX_CENTS;
}

/** A number as cents, if it is a whole number in range. For values that did not come from typed text. */
export function toCents(value: number): Parsed<Cents, 'not_whole' | 'negative' | 'too_large'> {
  if (!Number.isSafeInteger(value)) return { ok: false, reason: 'not_whole' };
  if (value < 0 || Object.is(value, -0)) return { ok: false, reason: 'negative' };
  if (value > MAX_CENTS) return { ok: false, reason: 'too_large' };
  return { ok: true, value: asCents(value) };
}

// A comma group never follows a leading zero: "0,001" is not a thousand-style way to write 1.
const WHOLE = /^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)$/;

/**
 * Typed text as cents. Accepted: digits; an optional leading "$"; commas only as correct thousands
 * separators; a point followed by one or two digits; ".5" is 50 cents. Everything else is an error
 * with a reason. The digits are read as written; no decimal number is made on the way.
 */
export function parseMoney(text: string): Parsed<Cents, MoneyReason> {
  const typed = text.trim();
  if (typed === '') return { ok: false, reason: 'empty' };
  const body = typed.startsWith('$') ? typed.slice(1).trim() : typed;
  if (body.startsWith('-')) return { ok: false, reason: 'negative' };
  const parts = body.split('.');
  const dollarsText = parts[0] ?? '';
  const centsText = parts[1];
  if (parts.length > 2 || /[^\d,.]/.test(body)) return { ok: false, reason: 'not_money' };
  if (dollarsText === '' && centsText === undefined) return { ok: false, reason: 'not_money' };
  if (centsText !== undefined && centsText.length === 0) return { ok: false, reason: 'not_money' };
  if (centsText !== undefined && centsText.includes(',')) return { ok: false, reason: 'bad_commas' };
  if (centsText !== undefined && centsText.length > 2) return { ok: false, reason: 'too_many_decimals' };
  if (dollarsText !== '' && !WHOLE.test(dollarsText)) {
    return { ok: false, reason: dollarsText.includes(',') ? 'bad_commas' : 'not_money' };
  }

  const digits = dollarsText.replaceAll(',', '').replace(/^0+(?=\d)/, '');
  // $100,000 has six digits; anything longer is over the cap whatever its cents are.
  if (digits.length > 6) return { ok: false, reason: 'too_large' };
  const dollars = digits === '' ? 0 : Number(digits);
  const fraction = centsText === undefined ? 0 : centsText.length === 1 ? Number(centsText) * 10 : Number(centsText);
  const total = dollars * 100 + fraction;
  if (total > MAX_CENTS) return { ok: false, reason: 'too_large' };
  return { ok: true, value: asCents(total) };
}

const GROUPED = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, useGrouping: true });

/** Cents as US dollars: 1234567 gives "$12,345.67". The only place cents become dollars. */
export function formatMoney(amount: Cents): string {
  const dollars = Math.floor(amount / 100);
  const rest = amount % 100;
  return `$${GROUPED.format(dollars)}.${rest < 10 ? '0' : ''}${rest}`;
}

/** The sum of some amounts, as a plain whole number. It can pass MAX_CENTS; the caller checks. */
export function sum(amounts: readonly number[]): number {
  let total = 0;
  for (const amount of amounts) total += amount;
  return total;
}
