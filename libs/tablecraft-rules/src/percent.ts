import { asCents, MAX_CENTS, type Cents, type Parsed } from './money';

declare const rateBrand: unique symbol;
/** A percent held as a whole number of thousandths of a percent: 8.875% is 8875, 20% is 20000. */
export type Rate = number & { readonly [rateBrand]: true };

/** 100%. */
export const MAX_RATE = 100_000;
/** One whole, in the same unit: dividing by this turns "amount times rate" back into an amount. */
const WHOLE = 100_000;
/** Half of one whole: adding it before the divide rounds a half cent up. */
const HALF = 50_000;

export type RateReason = 'empty' | 'negative' | 'too_many_decimals' | 'not_percent' | 'too_large';

export function isRate(value: unknown): value is Rate {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_RATE;
}

export function toRate(value: number): Parsed<Rate, 'not_whole' | 'negative' | 'too_large'> {
  if (!Number.isSafeInteger(value)) return { ok: false, reason: 'not_whole' };
  if (value < 0) return { ok: false, reason: 'negative' };
  if (value > MAX_RATE) return { ok: false, reason: 'too_large' };
  return { ok: true, value: value as Rate };
}

/**
 * Typed text as a rate. Accepted: digits, a point followed by one to three digits, an optional
 * trailing "%". "8.875" and "8.875%" both give 8875. Read digit by digit, as money is.
 */
export function parsePercent(text: string): Parsed<Rate, RateReason> {
  const typed = text.trim();
  if (typed === '') return { ok: false, reason: 'empty' };
  if (typed.startsWith('-')) return { ok: false, reason: 'negative' };
  const body = typed.endsWith('%') ? typed.slice(0, -1).trim() : typed;
  const found = /^(\d*)(?:\.(\d+))?$/.exec(body);
  if (found === null || body === '' || body === '.') return { ok: false, reason: 'not_percent' };
  const wholeText = (found[1] ?? '').replace(/^0+(?=\d)/, '');
  const fractionText = found[2] ?? '';
  if (fractionText.length > 3) return { ok: false, reason: 'too_many_decimals' };
  if (wholeText.length > 3) return { ok: false, reason: 'too_large' };
  const whole = wholeText === '' ? 0 : Number(wholeText);
  const thousandths = fractionText === '' ? 0 : Number(fractionText.padEnd(3, '0'));
  const rate = whole * 1000 + thousandths;
  if (rate > MAX_RATE) return { ok: false, reason: 'too_large' };
  return { ok: true, value: rate as Rate };
}

/** 8875 gives "8.875%", 20000 gives "20%". */
export function formatPercent(rate: Rate): string {
  const whole = Math.floor(rate / 1000);
  const thousandths = rate % 1000;
  if (thousandths === 0) return `${whole}%`;
  return `${whole}.${String(thousandths).padStart(3, '0').replace(/0+$/, '')}%`;
}

/**
 * A percent of an amount, rounded half up to the cent: one whole-number multiply and one whole-number
 * divide. `amount` may be up to twice MAX_CENTS (a bill after tax); the product stays far inside the
 * range where whole numbers are exact.
 */
export function percentOf(amount: number, rate: Rate): Cents {
  if (!Number.isSafeInteger(amount) || Object.is(amount, -0) || amount < 0 || amount > 2 * MAX_CENTS) {
    throw new RangeError('percentOf needs a whole number of cents from 0 to twice MAX_CENTS');
  }
  return asCents(Math.floor((amount * rate + HALF) / WHOLE));
}
