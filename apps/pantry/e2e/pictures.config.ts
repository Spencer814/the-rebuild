import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** The same server as the tests, running only the pictures, in one browser. */
export default defineConfig({
  ...base,
  testMatch: 'pictures.shots.ts',
  projects: (base.projects ?? []).filter((project) => project.name === 'chromium'),
});
