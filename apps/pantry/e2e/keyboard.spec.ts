import { expect, test } from '@playwright/test';
import { itemNames, statusLine, tabTo } from './helpers';

for (const width of [1280, 320]) test(`make a list and work through it with the keyboard alone, ${width} px wide`, async ({ page, browserName }) => {
  await page.setViewportSize({ width, height: 720 });
  const to = (target: ReturnType<typeof page.locator>) => tabTo(page, browserName, target);
  const press = (key: string) => page.keyboard.press(key);
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  await page.goto('/');
  await to(page.getByLabel('List name'));
  await page.keyboard.type('Keys');
  await press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Keys' })).toBeFocused();

  const name = page.getByRole('form', { name: 'Add an item' }).getByLabel('Name', { exact: true });
  await to(name);
  for (const item of ['Milk', 'Eggs']) {
    await page.keyboard.type(item);
    await press('Enter');
    await expect(page.getByRole('checkbox', { name: item })).toBeVisible();
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('');
  }

  await to(page.getByRole('checkbox', { name: 'Milk' }));
  await press('Space');
  await expect(statusLine(page)).toHaveText('Milk ticked.');

  // Eggs reaches the top, so focus lands on the one move button that still does something.
  await to(button('Move Eggs up'));
  await press('Enter');
  await expect(itemNames(page)).toHaveText(['Eggs', 'Milk']);
  await expect(button('Move Eggs down')).toBeFocused();

  await to(button('Rename Eggs'));
  await press('Enter');
  const field = page.locator('pantry-item-row input[type="text"]').first();
  await expect(field).toBeFocused();
  await press('ControlOrMeta+a');
  await page.keyboard.type('Large eggs');
  await press('Enter');
  await expect(button('Rename Large eggs')).toBeFocused();

  await to(button('Delete Large eggs'));
  await press('Enter');
  await expect(page.getByRole('checkbox', { name: 'Milk' })).toBeFocused();

  const removeTicked = button('Remove ticked items (1)');
  await to(removeTicked);
  await press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Remove ticked items?' });
  await expect(dialog).toBeVisible();
  await press('Escape');
  await expect(dialog).toBeHidden();
  await expect(removeTicked).toBeFocused();
  await press('Enter');
  await to(dialog.getByRole('button', { name: 'Remove' }));
  await press('Enter');
  await expect(itemNames(page)).toHaveCount(0);
});

test('delete a list with the keyboard and land on the first page', async ({ page, browserName }) => {
  const to = (target: ReturnType<typeof page.locator>) => tabTo(page, browserName, target);

  await page.goto('/');
  await to(page.getByLabel('List name'));
  await page.keyboard.type('Short lived');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Short lived' })).toBeFocused();
  const link = page.url();

  await to(page.locator('details.settings summary'));
  await page.keyboard.press('Enter');
  await to(page.getByRole('button', { name: 'Delete this list' }));
  await page.keyboard.press('Enter');
  await to(page.getByRole('button', { name: 'Delete list', exact: true }));
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Pantry' })).toBeFocused();
  await expect(page.getByText('List deleted.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Short lived' })).toHaveCount(0);
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1, name: 'This list was not found' })).toBeVisible();
});
