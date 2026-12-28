import { expect, test, type Browser, type Page } from '@playwright/test';
import { addItem, itemNames, listId, send, startList, statusLine } from './helpers';

/** A second browser with its own storage and history, standing in for another device. */
const otherBrowser = async (browser: Browser) => (await browser.newContext()).newPage();

/** Come back to a tab: the page asks for changes when its window gets focus. */
const refocus = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')));
const UPDATED = 'List updated with changes made somewhere else.';

test('a second browser on the same list sees changes when it gets focus again', async ({ page, browser }) => {
  const link = await startList(page, 'Shared');
  await addItem(page, 'Milk');
  const other = await otherBrowser(browser);
  await other.goto(link);
  await expect(itemNames(other)).toHaveText(['Milk']);
  await expect(other.getByText('This link is the only key to this list.')).toHaveCount(0);

  await addItem(page, 'Bread');
  await refocus(other);
  await expect(itemNames(other)).toHaveText(['Milk', 'Bread']);
  await expect(statusLine(other)).toHaveText(UPDATED);
});

test('a change from a second browser waits while a field is being edited, then shows', async ({ page, browser }) => {
  const link = await startList(page, 'Typing');
  await addItem(page, 'Milk');
  const other = await otherBrowser(browser);
  await other.goto(link);
  await other.getByRole('button', { name: 'Rename Milk' }).click();
  const field = other.locator('pantry-item-row form').getByLabel('Name', { exact: true });
  await expect(field).toBeFocused();
  await field.fill('Oat milk');

  await send(page, link, 'items', 'Eggs');
  let reads = 0;
  other.on('request', (request) => {
    if (request.method() === 'GET' && request.url().includes('/api/')) reads += 1;
  });
  await refocus(other);
  // Nothing should happen, so there is only time to wait for.
  await other.waitForTimeout(1000);
  await expect(field).toHaveValue('Oat milk');
  expect(reads).toBe(0);

  // Leaving the form pays the refresh that was put off.
  await other.getByRole('button', { name: 'Cancel' }).click();
  await expect(itemNames(other)).toHaveText(['Milk', 'Eggs']);
});

test('a move from a browser that has not seen the latest item is refused, and its list reloads', async ({ page, browser }) => {
  const link = await startList(page, 'Stale');
  await addItem(page, 'Milk');
  await addItem(page, 'Eggs');
  const other = await otherBrowser(browser);
  await other.goto(link);
  await expect(itemNames(other)).toHaveText(['Milk', 'Eggs']);

  await send(page, link, 'items', 'Bread');
  await other.getByRole('button', { name: 'Move Eggs up' }).click();
  await expect(statusLine(other)).toHaveText(
    'Moving Eggs was not saved. The list changed somewhere else. It has been reloaded; try the move again.',
  );
  await expect(itemNames(other)).toHaveText(['Milk', 'Eggs', 'Bread']);
});

test('a list deleted elsewhere turns into "not found"', async ({ page }) => {
  const link = await startList(page, 'Gone');
  const response = await page.request.delete(`/api/v1/lists/${listId(link)}`);
  expect(response.status()).toBe(204);
  await refocus(page);
  await expect(page.getByRole('heading', { level: 1, name: 'This list was not found' })).toBeVisible();
});
