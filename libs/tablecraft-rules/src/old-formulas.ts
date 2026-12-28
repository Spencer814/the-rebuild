// TEST CODE ONLY. Faulty stand-ins that restate, in new code, how the two 2016 apps did their sums:
// dollars as decimal numbers, each figure rounded on its own for display. Every example test runs
// its check against one of these and expects the check to FAIL, which shows the test can fail.
// `toFixed` is the fault being restated, so this is the one file where it is allowed.

/** What a decimal amount showed as, in cents: rounded for display with `toFixed(2)`. */
function shown(dollars: number): number {
  return Math.round(Number(dollars.toFixed(2)) * 100);
}

/** $10 dishes, 10% tax, then 20% tip on top, split evenly. The total and each share are rounded apart. */
export function oldMealSplit(dishes: number, diners: number): { total: number; each: number } {
  const total = dishes * 10 * 1.1 * 1.2;
  const each = total / diners;
  return { total: shown(total), each: shown(each) };
}

/** A meal with tax, then a tip on the taxed amount. Each of the three figures is rounded apart. */
export function oldMealCharges(base: number, taxPercent: number, tipPercent: number): { subtotal: number; tip: number; total: number } {
  const subtotal = base * (taxPercent / 100 + 1);
  const tip = subtotal * (tipPercent / 100);
  const total = tip + subtotal;
  return { subtotal: shown(subtotal), tip: shown(tip), total: shown(total) };
}

/** The earnings total: unrounded tips added up, and only the sum rounded. Also what each tip showed as. */
export function oldTipLog(meals: readonly { base: number; taxPercent: number; tipPercent: number }[]): { tips: number[]; total: number } {
  let running = 0;
  const tips: number[] = [];
  for (const meal of meals) {
    const tip = meal.base * (meal.taxPercent / 100 + 1) * (meal.tipPercent / 100);
    running += tip;
    tips.push(shown(tip));
  }
  return { tips, total: shown(running) };
}
