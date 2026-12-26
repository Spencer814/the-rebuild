import nx from '@nx/eslint-plugin';

/** Money is whole cents. These two turn it into text or decimals and are allowed only in the old-formula stand-ins. */
const NO_DECIMAL_MONEY = [
  { selector: "CallExpression[callee.property.name='toFixed']", message: 'No toFixed: money is whole cents, formatted in one place.' },
  { selector: "CallExpression[callee.name='parseFloat']", message: 'No parseFloat: read money from its digits.' },
  { selector: "CallExpression[callee.property.name='parseFloat']", message: 'No Number.parseFloat: read money from its digits.' },
];

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  { ignores: ['**/dist/**', '**/.wrangler/**', '**/.angular/**', '**/node_modules/**', '**/*.d.ts'] },
  {
    files: ['**/*.ts'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: false,
          allow: [],
          depConstraints: [
            // An app's code imports its own app's code and shared libraries, never another app.
            { sourceTag: 'app:pantry', onlyDependOnLibsWithTags: ['app:pantry', 'scope:shared'] },
            { sourceTag: 'app:tablecraft', onlyDependOnLibsWithTags: ['app:tablecraft', 'scope:shared'] },
            { sourceTag: 'app:worldwise', onlyDependOnLibsWithTags: ['app:worldwise', 'scope:shared'] },
            { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: ['scope:shared'] },
            // A contract library imports nothing but zod; its test files may also import vitest (see the override below).
            { sourceTag: 'type:contract', onlyDependOnLibsWithTags: [], allowedExternalImports: ['zod', 'vitest'] },
            { sourceTag: 'type:rules', onlyDependOnLibsWithTags: ['type:rules'], allowedExternalImports: ['zod', 'vitest', 'fast-check', 'node:*'] },
            // Browser code never imports Worker code; Worker code never imports Angular.
            { sourceTag: 'type:web', onlyDependOnLibsWithTags: ['type:contract', 'type:rules', 'type:ui'], bannedExternalImports: ['wrangler', '@cloudflare/*', 'cloudflare:*'] },
            { sourceTag: 'type:worker', onlyDependOnLibsWithTags: ['type:contract', 'type:rules'], bannedExternalImports: ['@angular/*', 'rxjs', 'rxjs/*'] },
          ],
        },
      ],
      'no-restricted-syntax': ['error', ...NO_DECIMAL_MONEY],
      // A test that is skipped or narrowed to one case proves nothing about the rest.
      'no-restricted-properties': [
        'error',
        { object: 'it', property: 'skip' }, { object: 'it', property: 'only' }, { object: 'it', property: 'todo' },
        { object: 'describe', property: 'skip' }, { object: 'describe', property: 'only' },
        { object: 'test', property: 'skip' }, { object: 'test', property: 'only' },
      ],
    },
  },
  { files: ['libs/tablecraft-rules/src/old-formulas.ts'], rules: { 'no-restricted-syntax': 'off' } },
  // Only a contract library's test files may import vitest; its other files import nothing but zod.
  {
    files: ['libs/*-contract/src/**/*.ts'],
    ignores: ['libs/*-contract/src/**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { paths: [{ name: 'vitest', message: 'A contract library imports nothing but zod outside its tests.' }] }] },
  },
];
