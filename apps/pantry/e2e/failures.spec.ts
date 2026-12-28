import { expect, test } from '@playwright/test';
import { addItem, API_URLS, cut, itemNames, openSettings, refuse, startList, statusLine } from './helpers';

const { lists: LISTS, list: ONE_LIST, items: ITEMS, item: ONE_ITEM } = API_URLS;

test('a tick that cannot be saved goes back, and the page says why', async ({ page }) => {
  await startList(page, 'Fails');
  await addItem(page, 'Milk');
  const box = page.getByRole('checkbox', { name: 'Milk' });

  await refuse(page, ONE_ITEM, 'PATCH', 500, 'server_error');
  await box.click();
  await expect(statusLine(page)).toHaveText('The tick on Milk was not saved. Something went wrong on our side. Try again in a moment.');
  await expect(box).not.toBeChecked();

  await page.unroute(ONE_ITEM);
  await cut(page, ONE_ITEM, 'PATCH');
  await box.click();
  await expect(statusLine(page)).toHaveText('The tick on Milk was not saved. No connection. Your change was not saved.');
  await expect(box).not.toBeChecked();
});

test('a failed add keeps what was typed and blames no field', async ({ page }) => {
  await startList(page, 'Offline');
  await cut(page, ITEMS, 'POST');
  const name = page.getByRole('form', { name: 'Add an item' }).getByLabel('Name', { exact: true });
  await name.fill('Milk');
  await name.press('Enter');
  await expect(page.locator('#add-error')).toHaveText('No connection. Your change was not saved.');
  await expect(name).toHaveValue('Milk');
  await expect(name).not.toHaveAttribute('aria-invalid');
  await expect(itemNames(page)).toHaveCount(0);
});

test('a field error sits by its field and takes focus there', async ({ page }) => {
  await startList(page, 'Fields');
  const form = page.getByRole('form', { name: 'Add an item' });
  const name = form.getByLabel('Name', { exact: true });
  const note = form.getByLabel('Note');

  await name.press('Enter');
  await expect(page.locator('#add-error')).toHaveText('Type a name.');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');

  await name.fill('Milk');
  await note.fill('x'.repeat(201));
  await note.press('Enter');
  await expect(page.locator('#add-error')).toHaveText('Use 200 characters or fewer for the note.');
  await expect(page.locator('.field').filter({ has: page.locator('#add-note') }).locator('#add-error')).toBeVisible();
  await expect(note).toBeFocused();
  await expect(note).toHaveAttribute('aria-invalid', 'true');
  await expect(note).toHaveAttribute('aria-describedby', 'add-error');
  await expect(name).not.toHaveAttribute('aria-invalid');
});

test('too many new lists says how long to wait', async ({ page }) => {
  await page.goto('/');
  await refuse(page, LISTS, 'POST', 429, 'rate_limited', { 'Retry-After': '30' });
  await page.getByLabel('List name').fill('Busy');
  await page.getByRole('button', { name: 'Start list' }).click();
  await expect(page.locator('#list-name-error')).toHaveText('Too many new lists at once. Wait 30 seconds, then try again.');
  await expect(page.getByLabel('List name')).not.toHaveAttribute('aria-invalid');
  await expect(page.getByLabel('List name')).toHaveValue('Busy');
});

test('a list that cannot be loaded says why and can be tried again', async ({ page }) => {
  const link = await startList(page, 'Later');
  const heading = page.getByRole('heading', { level: 1 });
  const again = page.getByRole('button', { name: 'Try again' });

  await refuse(page, ONE_LIST, 'GET', 429, 'rate_limited', { 'Retry-After': '30' });
  await page.goto(link);
  await page.reload();
  await expect(heading).toHaveText('Too many requests');
  await expect(page.getByText('Wait 30 seconds, then try again.')).toBeVisible();

  await page.unroute(ONE_LIST);
  await cut(page, ONE_LIST, 'GET');
  await again.click();
  await expect(heading).toHaveText('No connection');

  await page.unroute(ONE_LIST);
  await again.click();
  await expect(heading).toHaveText('Later');
});

test('loading is said in words', async ({ page }) => {
  const link = await startList(page, 'Slow');
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(ONE_LIST, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(link);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Loading your list…')).toBeVisible();
  answer();
  await expect(page.getByRole('heading', { level: 1, name: 'Slow' })).toBeVisible();
});

test('a refused add says why: too fast, the daily limit, a full list', async ({ page }) => {
  await startList(page, 'Limits');
  const name = page.getByRole('form', { name: 'Add an item' }).getByLabel('Name', { exact: true });
  const cases = [
    [429, 'rate_limited', 'Too many changes at once. Wait 30 seconds, then try again.'],
    [429, 'daily_cap', 'Pantry has reached its limit for new changes today. You can still read your list. Try again tomorrow.'],
    [409, 'list_full', 'This list is full. A list holds up to 200 items. Remove some to add more.'],
  ] as const;
  for (const [status, code, sentence] of cases) {
    await refuse(page, ITEMS, 'POST', status, code, { 'Retry-After': '30' });
    await name.fill('Milk');
    await name.press('Enter');
    await expect(page.locator('#add-error')).toHaveText(sentence);
    await expect(name).toHaveValue('Milk');
    await page.unroute(ITEMS);
  }
});

test('an item cannot be renamed to nothing', async ({ page }) => {
  await startList(page, 'Rename');
  await addItem(page, 'Milk');
  await page.getByRole('button', { name: 'Rename Milk' }).click();
  const field = page.locator('pantry-item-row form').getByLabel('Name', { exact: true });
  await field.fill('');
  await page.getByRole('button', { name: 'Save Milk' }).click();
  await expect(page.locator('pantry-item-row .error')).toHaveText('Type a name.');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
});

test('a setting that cannot be saved says why and blames no field', async ({ page }) => {
  await startList(page, 'Settings');
  await openSettings(page);
  await cut(page, ONE_LIST, 'PATCH');
  const field = page.getByLabel('List name');
  await field.fill('Renamed');
  await page.getByRole('button', { name: 'Rename list' }).click();
  await expect(page.locator('#settings-error')).toHaveText('No connection. Your change was not saved.');
  await expect(field).not.toHaveAttribute('aria-invalid');
  await expect(field).toHaveAttribute('aria-describedby', 'settings-error');
});
