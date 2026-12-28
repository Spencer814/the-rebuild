import { expect, test } from '@playwright/test';
import { addCategory, addItem, itemNames, startList, statusLine } from './helpers';

test('a reload keeps the list, its order, ticks, notes and categories', async ({ page }) => {
  await startList(page, 'Weekend');
  await addItem(page, 'Apples', '6, any kind');
  await addItem(page, 'Bread');
  await addCategory(page, 'Bakery');

  // Each change is waited for, so the reload cannot overtake a request.
  await page.getByRole('checkbox', { name: 'Apples' }).check();
  await expect(statusLine(page)).toHaveText('Apples ticked.');
  await page.getByRole('button', { name: 'Move Bread up' }).click();
  await expect(statusLine(page)).toHaveText('Bread moved up, now 1 of 2.');

  await page.reload();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Weekend');
  // The "only key" note belongs to the visit that made the list.
  await expect(page.getByText('This link is the only key to this list.')).toHaveCount(0);
  await expect(itemNames(page)).toHaveText(['Bread', 'Apples']);
  await expect(page.getByRole('checkbox', { name: 'Apples' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Bread' })).not.toBeChecked();
  await expect(page.getByText('6, any kind')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Bakery' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Weekend' }).click();
  await expect(itemNames(page)).toHaveText(['Bread', 'Apples']);
});

test('typed markup is shown as text and never runs', async ({ page }) => {
  const listName = '<img src=x onerror="window.ran=1">';
  const itemName = '<b>bold</b>';
  const note = '<script>window.ran=1</script>';
  const category = '<i>slanted</i>';

  await startList(page, listName);
  await addCategory(page, category);
  await addItem(page, itemName, note, category);

  const check = async (): Promise<void> => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(listName);
    await expect(itemNames(page)).toHaveText([itemName]);
    await expect(page.getByText(note, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: category })).toBeVisible();
    await expect(page.locator('main :is(img, b, i, script)')).toHaveCount(0);
    expect(await page.evaluate(() => 'ran' in window)).toBe(false);
  };
  await check();
  await page.reload();
  await check();

  await expect(page).toHaveTitle(`${listName}: Pantry`);
  await page.goto('/');
  await expect(page.getByRole('link', { name: listName })).toBeVisible();
  await expect(page.locator('main img')).toHaveCount(0);
});
