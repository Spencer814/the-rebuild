import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@rebuild/pantry-contract': fileURLToPath(new URL('../../libs/pantry-contract/src/index.ts', import.meta.url)) },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
