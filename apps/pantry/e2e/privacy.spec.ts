import { expect, test, type Page } from '@playwright/test';
import { addItem, statusLine } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('pages arrive with their security headers and ask not to be indexed', async ({ page }) => {
  for (const path of ['/', '/l']) {
    const response = await page.goto(path);
    const headers = response?.headers() ?? {};
    expect(headers['content-security-policy'], path).toContain("default-src 'none'");
    expect(headers['referrer-policy'], path).toBe('no-referrer');
    expect(headers['x-content-type-options'], path).toBe('nosniff');
  }
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('a whole visit breaks no security rule, asks no other host and sets no cookie', async ({ page, context, baseURL }) => {
  const broken: string[] = [];
  const hosts = new Set<string>();
  await page.exposeFunction('reportViolation', (what: string) => void broken.push(what));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const { reportViolation } = window as unknown as { reportViolation: (what: string) => void };
      reportViolation(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on('pageerror', (error) => broken.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) broken.push(message.text());
  });
  page.on('request', (request) => hosts.add(new URL(request.url()).host));

  await page.goto('/');
  await button(page, 'Try a sample list').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sample list' })).toBeVisible();
  await addItem(page, 'Bread');
  await page.getByRole('checkbox', { name: 'Bread' }).check();
  await expect(statusLine(page)).toHaveText('Bread ticked.');
  await button(page, 'Rename Bread').click();
  await button(page, 'Cancel').click();
  await button(page, 'Remove ticked items (1)').click();
  await button(page, 'Remove').click();
  await expect(statusLine(page)).toHaveText('1 ticked item removed.');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Sample list' })).toBeVisible();

  expect(broken).toEqual([]);
  expect([...hosts]).toEqual([new URL(baseURL ?? '').host]);
  expect(await context.cookies()).toEqual([]);

  // A style element breaks the policy: this shows that a broken rule would have been heard.
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = 'body {}';
    document.head.append(style);
  });
  await expect.poll(() => broken.join(' ')).toContain('style-src');
});
