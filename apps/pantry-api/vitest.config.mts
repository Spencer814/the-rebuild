import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(async () => {
  const migrations = await readD1Migrations(here('./migrations'));
  return {
    resolve: { alias: { '@rebuild/pantry-contract': here('../../libs/pantry-contract/src/index.ts') } },
    plugins: [
      cloudflareTest({
        wrangler: { configPath: here('./wrangler.test.jsonc') },
        miniflare: { bindings: { MIGRATIONS: migrations } },
      }),
    ],
    test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], setupFiles: [here('./test/setup.ts')] },
  };
});
