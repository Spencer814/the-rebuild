import { expect, test, type Page } from '@playwright/test';
import { THEME_KEY } from '../src/app/core/theme';
import { addCategory, addItem, itemNames, openSettings, startList, statusLine } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const headings = (page: Page) => page.locator('section.group h2');

test('the note about the link shows once, on the visit that made the list', async ({ page }) => {
  await startList(page, 'Once');
  const note = page.getByText('This link is the only key to this list.');
  await expect(note).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Once' })).toBeVisible();
  await expect(note).toHaveCount(0);
  await page.goBack();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Once' })).toBeVisible();
  await expect(note).toHaveCount(0);
});

test('a renamed item and a deleted one are still that way after a reload', async ({ page }) => {
  await startList(page, 'Edits');
  for (const name of ['Milk', 'Eggs', 'Flour']) await addItem(page, name);

  await button(page, 'Rename Milk').click();
  await page.locator('pantry-item-row form').getByLabel('Name', { exact: true }).fill('Oat milk');
  await button(page, 'Save Milk').click();
  await expect(statusLine(page)).toHaveText('Milk renamed to Oat milk.');
  await button(page, 'Delete Eggs').click();
  await expect(statusLine(page)).toHaveText('Eggs deleted.');
  await expect(page.getByRole('checkbox', { name: 'Flour' })).toBeFocused();

  await page.reload();
  await expect(itemNames(page)).toHaveText(['Oat milk', 'Flour']);
});

test('ticked items are struck through, and can be removed together', async ({ page }) => {
  await startList(page, 'Ticks');
  await addItem(page, 'Milk');
  await addItem(page, 'Eggs');
  await page.getByRole('checkbox', { name: 'Milk' }).check();
  await expect(statusLine(page)).toHaveText('Milk ticked.');
  await expect(itemNames(page).first()).toHaveCSS('text-decoration-line', 'line-through');

  await button(page, 'Remove ticked items (1)').click();
  await button(page, 'Remove').click();
  await expect(statusLine(page)).toHaveText('1 ticked item removed.');
  await page.reload();
  await expect(itemNames(page)).toHaveText(['Eggs']);
});

test('rename a category, move an item into it, then delete it and keep the item', async ({ page }) => {
  await startList(page, 'Shelves');
  await addItem(page, 'Milk');
  await addCategory(page, 'Dairy');
  await page.getByLabel('Category name').fill('Chilled');
  await button(page, 'Rename Dairy').click();
  await expect(statusLine(page)).toHaveText('Category Dairy renamed to Chilled.');

  await button(page, 'Rename Milk').click();
  await page.locator('pantry-item-row form').getByLabel('Category').selectOption({ label: 'Chilled' });
  await button(page, 'Save Milk').click();
  await expect(statusLine(page)).toHaveText('Milk moved to Chilled.');
  await expect(headings(page)).toHaveText(['Chilled']);

  await button(page, 'Delete category Chilled').click();
  await button(page, 'Delete category').click();
  await expect(statusLine(page)).toHaveText('Category Chilled deleted. Its items are now in No category.');
  await expect(page.getByLabel('New category')).toBeFocused();
  await page.reload();
  await expect(headings(page)).toHaveText(['No category']);
  await expect(itemNames(page)).toHaveText(['Milk']);
});

test('a renamed list carries its new name to the title and the first page', async ({ page }) => {
  await startList(page, 'Before');
  await openSettings(page);
  await page.getByLabel('List name').fill('After');
  await button(page, 'Rename list').click();
  await expect(statusLine(page)).toHaveText('List renamed to After.');
  await expect(page).toHaveTitle('After: Pantry');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'After' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Before' })).toHaveCount(0);
});

test('copy link puts the list address on the clipboard', async ({ page }) => {
  await page.addInitScript(() => {
    const writeText = async (text: string) => void Object.assign(window, { copied: text });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });
  const link = await startList(page, 'Share');
  await button(page, 'Copy link').click();
  await expect(statusLine(page)).toHaveText('Link copied.');
  expect(await page.evaluate(() => (window as unknown as { copied?: string }).copied)).toBe(link);
});

test('the sample list opens with its made-up items', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Try a sample list').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sample list' })).toBeVisible();
  await expect(headings(page)).toHaveText(['Produce', 'Dairy', 'Pantry', 'No category']);
  await expect(itemNames(page)).toHaveText(['Apples', 'Spinach', 'Milk', 'Butter', 'Rice', 'Batteries']);
});

test('the first page remembers five lists and can forget them', async ({ page }) => {
  for (let number = 1; number <= 6; number += 1) await startList(page, `List ${number}`);
  await page.goto('/');
  const recent = page.locator('ul.recent a');
  await expect(recent).toHaveText(['List 6', 'List 5', 'List 4', 'List 3', 'List 2']);
  await expect(page.getByText('Anyone using this browser can open these.')).toBeVisible();
  await expect(page.getByText('A deleted list can remain in a backup for up to 7 more days.')).toBeVisible();

  await button(page, 'Forget List 4').click();
  await page.reload();
  await expect(recent).toHaveText(['List 6', 'List 5', 'List 3', 'List 2']);

  await button(page, 'Forget all').click();
  await expect(recent).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeVisible();
  await expect(recent).toHaveCount(0);
});

test('a new list says it is empty', async ({ page }) => {
  await startList(page, 'Bare');
  await expect(page.getByText('Nothing on this list yet.')).toBeVisible();
  await addItem(page, 'Milk');
  await expect(page.getByText('Nothing on this list yet.')).toHaveCount(0);
});

test('focus stays with a moved item, and moves on after a delete', async ({ page }) => {
  await startList(page, 'Focus');
  for (const name of ['Apples', 'Bread', 'Cheese', 'Dates']) await addItem(page, name);

  // Not yet at the top, so the same button keeps focus.
  await button(page, 'Move Dates up').click();
  await expect(statusLine(page)).toHaveText('Dates moved up, now 3 of 4.');
  await expect(button(page, 'Move Dates up')).toBeFocused();

  // The last item has no next one: the one before takes focus, then the Name field.
  await button(page, 'Delete Cheese').click();
  await expect(page.getByRole('checkbox', { name: 'Dates' })).toBeFocused();
  await button(page, 'Delete Bread').click();
  await expect(page.getByRole('checkbox', { name: 'Dates' })).toBeFocused();
  await button(page, 'Delete Dates').click();
  await expect(page.getByRole('checkbox', { name: 'Apples' })).toBeFocused();
  await button(page, 'Delete Apples').click();
  await expect(page.getByRole('form', { name: 'Add an item' }).getByLabel('Name', { exact: true })).toBeFocused();
});

test('the theme follows the device until chosen, and the choice is kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const root = page.locator('html');
  const body = page.locator('body');
  await expect(root).not.toHaveAttribute('data-theme');
  const night = await body.evaluate((element) => getComputedStyle(element).backgroundColor);

  await page.getByLabel('Theme').selectOption('day');
  await expect(root).toHaveAttribute('data-theme', 'day');
  await expect(body).not.toHaveCSS('background-color', night);
  await page.reload();
  await expect(page.getByLabel('Theme')).toHaveValue('day');
  await expect(root).toHaveAttribute('data-theme', 'day');

  await startList(page, 'Theme');
  await expect(root).toHaveAttribute('data-theme', 'day');
  await page.getByLabel('Theme').selectOption('system');
  await expect(root).not.toHaveAttribute('data-theme');
  await expect(body).toHaveCSS('background-color', night);
});

test('a kept palette is on the page before the app starts', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript((key) => localStorage.setItem(key, 'night'), THEME_KEY);
  // Only the early script may load, so the app never starts.
  await page.route('**/*.js', (route) => (route.request().url().endsWith('/theme.js') ? route.continue() : route.abort()));
  await page.goto('/');
  await expect(page.locator('pantry-root')).toBeEmpty();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
});
