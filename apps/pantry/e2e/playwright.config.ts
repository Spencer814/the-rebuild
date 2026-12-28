import { defineConfig, devices } from '@playwright/test';

// Run from the repository root: npx playwright test -c apps/pantry/e2e/playwright.config.ts
const port = Number(process.env['E2E_PORT'] ?? 4412);
const config = 'apps/pantry/e2e/wrangler.jsonc';
const state = 'tmp/pantry-e2e';

export default defineConfig({
  testDir: '.',
  outputDir: '../../../test-results/pantry',
  workers: 1,
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: [
      'npx nx run pantry:build',
      `npx wrangler d1 migrations apply pantry-e2e --local --persist-to ${state} -c ${config}`,
      // The saved state outlives the run; empty it, or the day's cap of 500 new lists is used up after a few runs.
      `npx wrangler d1 execute pantry-e2e --local --persist-to ${state} -c ${config} --command "DELETE FROM usage; DELETE FROM lists;"`,
      `npx wrangler dev -c ${config} --persist-to ${state} --ip 127.0.0.1 --port ${port}`,
    ].join(' && '),
    cwd: '../../..',
    env: { CI: 'true', WRANGLER_SEND_METRICS: 'false' },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
