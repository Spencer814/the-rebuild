import { expect, type Locator, type Page, type Route } from '@playwright/test';

export const statusLine = (page: Page): Locator => page.locator('pantry-status-line');
export const itemNames = (page: Page): Locator => page.locator('pantry-item-row .name');

// Fields are found by role, not getByLabel: after an axe scan in the same document that crashes Firefox here.

/** Start a list from the first page and return its link. */
export async function startList(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'List name' }).fill(name);
  await page.getByRole('button', { name: 'Start list' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  return page.url();
}

export async function addItem(page: Page, name: string, note = '', category?: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Add an item' });
  const before = await itemNames(page).count();
  await form.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await form.getByRole('textbox', { name: 'Note' }).fill(note);
  if (category !== undefined) await form.getByRole('combobox', { name: 'Category' }).selectOption({ label: category });
  await form.getByRole('button', { name: 'Add item' }).click();
  await expect(itemNames(page)).toHaveCount(before + 1);
}

export async function openSettings(page: Page): Promise<void> {
  const settings = page.locator('details.settings');
  if ((await settings.getAttribute('open')) === null) await settings.locator('summary').click();
}

export async function addCategory(page: Page, name: string): Promise<void> {
  await openSettings(page);
  await page.getByRole('textbox', { name: 'New category' }).fill(name);
  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
}

/** The list's id, from its link. */
export const listId = (link: string): string => new URL(link).hash.slice(1);

/** Add something straight through the API, as another device would, or to set up many rows. */
export async function send(page: Page, link: string, path: string, name: string): Promise<void> {
  const response = await page.request.post(`/api/v1/lists/${listId(link)}/${path}`, { data: { name } });
  expect(response.status(), `POST ${path}`).toBe(201);
}

/** Press Tab until `target` has focus, as a keyboard user would. */
export async function tabTo(page: Page, browserName: string, target: Locator): Promise<void> {
  // Safari on a Mac steps over buttons and links unless Option is held.
  const key = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target, 'not reachable with Tab').toBeFocused();
}

/** Answer one kind of request with an error, as the API would word it. */
export async function refuse(page: Page, url: string, method: string, status: number, code: string, headers: Record<string, string> = {}) {
  await page.route(url, (route: Route) =>
    route.request().method() === method
      ? route.fulfill({ status, headers, json: { error: { code, message: 'test' } } })
      : route.continue(),
  );
}

/** Lose the connection for one kind of request. */
export async function cut(page: Page, url: string, method: string) {
  await page.route(url, (route: Route) => (route.request().method() === method ? route.abort() : route.continue()));
}

export const API_URLS = {
  lists: '**/api/v1/lists',
  list: '**/api/v1/lists/*',
  items: '**/api/v1/lists/*/items',
  item: '**/api/v1/lists/*/items/*',
};
