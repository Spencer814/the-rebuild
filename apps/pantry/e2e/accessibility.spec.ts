import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addCategory, addItem, itemNames, send, startList, statusLine, tabTo } from './helpers';

/**
 * Known test gap, Firefox only. Playwright 1.65.1's Firefox (159.0, build 1572) crashes its page ("Page crashed",
 * content process signal 11) when axe runs any of these six rules over a `<section aria-labelledby>`, which this
 * app uses for named regions. On Firefox they are left out; Chromium and WebKit run every rule on every section,
 * and Firefox still runs all the other rules and the unique-id check. The three-line probe is
 * a page with one `<section aria-labelledby>` and a heading, scanned by axe: remove this list when a newer build passes it.
 */
const FIREFOX_CRASHING_RULES = [
  'aria-allowed-attr', 'aria-conditional-attr', 'aria-prohibited-attr', 'nested-interactive', 'label-content-name-mismatch', 'target-size',
];

/** No two elements share an id, and axe finds no WCAG 2.2 A or AA fault, in both themes, with more contrast too. */
async function expectSound(page: Page, where: string): Promise<void> {
  const repeated = await page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]'), (element) => element.id);
    return ids.filter((id, index) => ids.indexOf(id) !== index);
  });
  expect(repeated, `repeated ids: ${where}`).toEqual([]);

  for (const [colorScheme, contrast] of [
    ['light', 'no-preference'], ['dark', 'no-preference'], ['light', 'more'], ['dark', 'more'],
  ] as const) {
    await page.emulateMedia({ colorScheme, contrast, reducedMotion: 'reduce' });
    const scan = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
    if (page.context().browser()?.browserType().name() === 'firefox') scan.disableRules(FIREFOX_CRASHING_RULES);
    const result = await scan.analyze();
    const faults = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    expect(faults, `axe, ${colorScheme}, contrast ${contrast}: ${where}`).toEqual([]);
  }
}

test('every state of both pages has unique ids and passes axe', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeVisible();
  await expectSound(page, 'first visit');

  await page.getByRole('button', { name: 'Start list' }).click();
  await expect(page.getByText('Type a name.')).toBeVisible();
  // Not getByLabel: after an axe scan in the same document it crashes Firefox on this page (cause unknown).
  await expect(page.getByRole('textbox', { name: 'List name' })).toBeFocused();
  await expectSound(page, 'name missing');

  await startList(page, 'Access');
  await expectSound(page, 'empty list');

  await addCategory(page, 'Dairy');
  await addCategory(page, 'Produce');
  // A refused name marks its own field and no other.
  await page.getByRole('textbox', { name: 'New category' }).fill('Dairy');
  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(page.getByRole('textbox', { name: 'New category' })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('details.settings input[aria-invalid], details.settings input[aria-describedby]')).toHaveCount(1);
  await expectSound(page, 'category name taken');
  await page.getByRole('textbox', { name: 'New category' }).fill('');
  // Two items with one name: their ids must still differ.
  await addItem(page, 'Milk', 'whole', 'Dairy');
  await addItem(page, 'Milk', '', 'Produce');
  await addItem(page, 'Batteries');
  await expectSound(page, 'list with items and open settings');

  await page.getByRole('button', { name: 'Rename Batteries' }).click();
  await expectSound(page, 'editing an item');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Delete this list' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete this list?' })).toBeVisible();
  await expectSound(page, 'confirm dialog');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Access' })).toBeVisible();
  await expectSound(page, 'first page with a recent list');

  await page.goto(`/l#${'a'.repeat(22)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'This list was not found' })).toBeVisible();
  await expectSound(page, 'list not found');
});

test('thirty items still have unique ids and pass axe', async ({ page }) => {
  const link = await startList(page, 'Long');
  for (let number = 1; number <= 30; number += 1) await send(page, link, 'items', `Item ${number}`);
  await page.reload();
  await expect(itemNames(page)).toHaveCount(30);
  await expectSound(page, 'thirty items');
});

/** Every visible control is at least 44 px high. */
async function expectTallControls(page: Page, where: string): Promise<void> {
  const low = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button, input[type="text"], select, summary, label.tick, ul.recent a'))
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => ({ name: element.textContent?.trim() || element.id, height: element.getBoundingClientRect().height }))
      .filter((control) => control.height < 43.9),
  );
  expect(low, `controls under 44px: ${where}`).toEqual([]);
}

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test('at 320 px, long names wrap and every control is tall enough', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const long = 'W'.repeat(80);

  await page.goto('/');
  await expectTallControls(page, 'first visit');
  await startList(page, long);
  await addCategory(page, long);
  await addItem(page, long, long, long);
  await expect(statusLine(page)).toHaveText(`${long} added to ${long}.`);
  await expectTallControls(page, 'list');
  expect(await pageWidth(page), 'list').toBeLessThanOrEqual(320);

  await page.getByRole('button', { name: `Rename ${long}` }).first().click();
  await expectTallControls(page, 'editing');
  expect(await pageWidth(page), 'editing').toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: `Delete category ${long}` }).click();
  const dialog = page.getByRole('dialog');
  await expectTallControls(page, 'dialog');
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth), 'dialog').toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/');
  await expect(page.getByRole('link', { name: long })).toBeVisible();
  await expectTallControls(page, 'first page with a recent list');
  expect(await pageWidth(page), 'first page').toBeLessThanOrEqual(320);
});

test('with forced colors, focus and ticks still show', async ({ page, browserName }) => {
  // WebKit does not emulate forced colors, so there this only repeats the ordinary case.
  await page.emulateMedia({ forcedColors: 'active' });
  await startList(page, 'Forced');
  await addItem(page, 'Milk');
  await page.getByRole('checkbox', { name: 'Milk' }).check();
  await expect(itemNames(page)).toHaveCSS('text-decoration-line', 'line-through');
  const rename = page.getByRole('button', { name: 'Rename Milk' });
  await tabTo(page, browserName, rename);
  await expect(rename).toHaveCSS('outline-style', 'solid');
});

/** Every element or pseudo-element with a transition or animation longer than nothing. */
const moving = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    for (const element of Array.from(document.querySelectorAll('*'))) {
      for (const pseudo of [null, '::before', '::after', '::backdrop']) {
        const style = getComputedStyle(element, pseudo);
        const times = `${style.transitionDuration},${style.animationDuration}`.split(',');
        // A length over zero has a digit other than 0 in it.
        if (times.some((time) => /[1-9]/.test(time))) found.push(`${element.tagName}${pseudo ?? ''} ${element.className}`);
      }
    }
    return found;
  });

test('with reduced motion, nothing has a transition or an animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeVisible();
  expect(await moving(page), 'first page').toEqual([]);
  await startList(page, 'Still');
  await addItem(page, 'Milk');
  expect(await moving(page), 'list').toEqual([]);
  await page.locator('details.settings summary').click();
  await page.getByRole('button', { name: 'Delete this list' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await moving(page), 'dialog').toEqual([]);
  await page.getByRole('button', { name: 'Cancel' }).click();

  // A transition set on one element shows the check can see one, and that the setting removes it.
  const give = () => page.locator('h1').evaluate((element) => void (element.style.transition = 'opacity 1s'));
  await give();
  expect(await moving(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await moving(page)).not.toEqual([]);
});
