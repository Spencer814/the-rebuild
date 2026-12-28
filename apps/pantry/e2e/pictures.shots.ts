// Not a test: PICTURES_DIR=<folder> npx playwright test -c apps/pantry/e2e/pictures.config.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  addCategory, addItem, API_URLS, cut, listId, openSettings, refuse, send, startList, statusLine,
} from './helpers';

const folder = resolve(process.env['PICTURES_DIR'] ?? 'tmp/pantry-pictures');
const sizes = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const palettes = [
  { name: 'day', colorScheme: 'light' },
  { name: 'night', colorScheme: 'dark' },
] as const;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const addForm = (page: Page) => page.getByRole('form', { name: 'Add an item' });

async function sampleList(page: Page): Promise<string> {
  await page.goto('/');
  await button(page, 'Try a sample list').click();
  await expect(heading(page, 'Sample list')).toBeVisible();
  return page.url();
}

/** Load `link` afresh. Going to the address already shown only moves within the page. */
async function reopen(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.reload({ waitUntil: 'domcontentloaded' });
}

interface Picture {
  name: string;
  about: string;
  /** A dialog is pictured as the window shows it, not the whole page. */
  window?: boolean;
  make: (page: Page) => Promise<void>;
}

const PICTURES: Picture[] = [
  { name: 'start', about: 'First visit', make: async (page) => {
    await page.goto('/');
    await expect(heading(page, 'Pantry')).toBeVisible();
  } },
  { name: 'start-name-missing', about: 'No name typed', make: async (page) => {
    await page.goto('/');
    await button(page, 'Start list').click();
    await expect(page.getByText('Type a name.')).toBeVisible();
  } },
  { name: 'start-recent', about: 'Lists opened on this device', make: async (page) => {
    await startList(page, 'Weekend');
    await startList(page, 'Camping');
    await page.goto('/');
    await expect(page.locator('ul.recent a')).toHaveCount(2);
  } },
  { name: 'start-deleted', about: 'After deleting a list', make: async (page) => {
    await startList(page, 'Old list');
    await openSettings(page);
    await button(page, 'Delete this list').click();
    await button(page, 'Delete list').click();
    await expect(page.getByText('List deleted.')).toBeVisible();
  } },
  { name: 'new-list', about: 'A new list, empty, with the note about its link', make: async (page) => {
    await startList(page, 'Weekend');
    await expect(page.getByText('Nothing on this list yet.')).toBeVisible();
  } },
  { name: 'list', about: 'A list with categories and notes', make: async (page) => {
    await sampleList(page);
    await expect(page.locator('pantry-item-row')).toHaveCount(6);
  } },
  { name: 'ticked', about: 'Ticked items and the status line', make: async (page) => {
    await sampleList(page);
    await page.getByRole('checkbox', { name: 'Apples' }).check();
    await page.getByRole('checkbox', { name: 'Milk' }).check();
    await expect(statusLine(page)).toHaveText('Milk ticked.');
  } },
  { name: 'moved', about: 'Moving an item', make: async (page) => {
    await sampleList(page);
    await button(page, 'Move Spinach up').click();
    await expect(statusLine(page)).toHaveText('Spinach moved up, now 1 of 2.');
  } },
  { name: 'shared', about: 'Copying the link', make: async (page) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => undefined } });
    });
    await startList(page, 'Weekend');
    await addItem(page, 'Apples', '6, any kind');
    await button(page, 'Copy link').click();
    await expect(statusLine(page)).toHaveText('Link copied.');
  } },
  { name: 'editing', about: 'Renaming an item', make: async (page) => {
    await sampleList(page);
    await button(page, 'Rename Milk').click();
    await expect(page.locator('pantry-item-row form')).toBeVisible();
  } },
  { name: 'field-error', about: 'A note that is too long', make: async (page) => {
    await startList(page, 'Weekend');
    await addForm(page).getByLabel('Name', { exact: true }).fill('Apples');
    await addForm(page).getByLabel('Note').fill('long '.repeat(41));
    await button(page, 'Add item').click();
    await expect(page.locator('#add-error')).toBeVisible();
  } },
  { name: 'settings', about: 'List settings open', make: async (page) => {
    await sampleList(page);
    await openSettings(page);
    await expect(button(page, 'Delete this list')).toBeVisible();
  } },
  { name: 'confirm', about: 'Asking before the list is deleted', window: true, make: async (page) => {
    await sampleList(page);
    await openSettings(page);
    await button(page, 'Delete this list').click();
    await expect(page.getByRole('dialog')).toBeVisible();
  } },
  { name: 'tick-failed', about: 'A tick that could not be saved', make: async (page) => {
    await sampleList(page);
    await cut(page, API_URLS.item, 'PATCH');
    await page.getByRole('checkbox', { name: 'Apples' }).click();
    await expect(statusLine(page)).toContainText('No connection.');
  } },
  { name: 'add-limited', about: 'Too many changes at once', make: async (page) => {
    await startList(page, 'Weekend');
    await refuse(page, API_URLS.items, 'POST', 429, 'rate_limited', { 'Retry-After': '30' });
    await addForm(page).getByLabel('Name', { exact: true }).fill('Apples');
    await button(page, 'Add item').click();
    await expect(page.locator('#add-error')).toBeVisible();
  } },
  { name: 'from-elsewhere', about: 'A change made somewhere else arrives', make: async (page) => {
    const link = await startList(page, 'Shared');
    await addItem(page, 'Milk');
    await send(page, link, 'items', 'Bread');
    await page.evaluate(() => void window.dispatchEvent(new Event('focus')));
    // Adding left focus in the form, where a refresh waits.
    await page.getByRole('heading', { level: 1 }).focus();
    await expect(statusLine(page)).toHaveText('List updated with changes made somewhere else.');
  } },
  { name: 'loading', about: 'While the list loads', make: async (page) => {
    const link = await startList(page, 'Weekend');
    await page.route(API_URLS.list, () => undefined);
    await reopen(page, link);
    await expect(page.getByText('Loading your list…')).toBeVisible();
  } },
  { name: 'load-limited', about: 'Too many requests while loading', make: async (page) => {
    const link = await startList(page, 'Weekend');
    await refuse(page, API_URLS.list, 'GET', 429, 'rate_limited', { 'Retry-After': '30' });
    await reopen(page, link);
    await expect(heading(page, 'Too many requests')).toBeVisible();
  } },
  { name: 'load-offline', about: 'No connection while loading', make: async (page) => {
    const link = await startList(page, 'Weekend');
    await cut(page, API_URLS.list, 'GET');
    await reopen(page, link);
    await expect(heading(page, 'No connection')).toBeVisible();
  } },
  { name: 'not-found', about: 'A list that is gone', make: async (page) => {
    const link = await startList(page, 'Weekend');
    expect((await page.request.delete(`/api/v1/lists/${listId(link)}`)).status()).toBe(204);
    await reopen(page, link);
    await expect(heading(page, 'This list was not found')).toBeVisible();
  } },
  { name: 'long-names', about: 'Long unbroken names wrap', make: async (page) => {
    const long = 'W'.repeat(80);
    await startList(page, long);
    await addCategory(page, long);
    await addItem(page, long, long, long);
    await expect(statusLine(page)).toContainText('added to');
  } },
];

const file = (picture: string, palette: string, width: number) => `${picture}-${palette}-${width}.png`;

/** The views that tell the story, shown first. */
const STORY: [name: string, sentence: string][] = [
  ['start', 'The first page: name a list or try a sample, with no account.'],
  ['ticked', 'A list in use: items sit under their categories, and ticked ones are struck through.'],
  ['moved', 'An arrow button moves an item, and the page says where it is now.'],
  ['shared', 'Copy link gives the address that lets anyone who has it read and change the list.'],
  ['settings', 'List settings: rename the list, manage its categories or delete it.'],
  ['tick-failed', 'When a change cannot be saved, the item goes back and the page says why.'],
];

const figure = (name: string, label: string) =>
  `<figure><a href="${name}"><img src="${name}" alt="Missing: ${name}" loading="lazy"></a><figcaption>${label}</figcaption></figure>`;

test.beforeAll(() => {
  mkdirSync(folder, { recursive: true });
  const story = STORY.map(([name, sentence]) =>
    `<section><p>${sentence}</p><div class="pair">${figure(file(name, 'day', 1440), 'Computer, Day')}${figure(file(name, 'night', 390), 'Phone, Night')}</div></section>`,
  );
  const all = PICTURES.map((picture) => {
    const figures = sizes.flatMap(({ width }) =>
      palettes.map((palette) => figure(file(picture.name, palette.name, width), `${palette.name}, ${width}`)),
    );
    return `<section><h2>${picture.about}</h2><div class="grid">${figures.join('')}</div></section>`;
  });
  writeFileSync(
    resolve(folder, 'look.html'),
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Pantry pictures</title><style>
body{font:16px/1.5 system-ui;margin:2rem auto;max-width:72rem;padding:0 1rem;background:#777;color:#fff}
.pair{display:grid;grid-template-columns:3fr 1fr;gap:1rem;align-items:start}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));gap:1rem;align-items:start}
figure{margin:0}img{width:100%;border:1px solid #000}summary{font-size:1.25rem;cursor:pointer;margin:2rem 0}
</style><h1>Pantry</h1>${story.join('')}<details><summary>All pictures</summary>${all.join('')}</details></html>`,
  );
});

for (const size of sizes) {
  for (const palette of palettes) {
    for (const picture of PICTURES) {
      test(`${picture.name}, ${palette.name}, ${size.width}`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ colorScheme: palette.colorScheme, reducedMotion: 'reduce' });
        await picture.make(page);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: resolve(folder, file(picture.name, palette.name, size.width)), fullPage: !picture.window });
      });
    }
  }
}
