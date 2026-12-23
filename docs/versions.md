# Versions

Checked with `npm view` on 23 December 2026.

| Package | Pin | Reason |
| --- | --- | --- |
| nx, @nx/angular | 24.2.1 | `@nx/angular` accepts Angular `>= 21.0.0 < 23.0.0` |
| @angular/core | 22.3.4 | Newest inside that range. Needs Node `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0` |
| @angular/cli, @angular/build | 22.3.2 | Newest |
| typescript | 6.0.3 | Not the newest (7.1.2): `@angular/build` 22.3.2 needs `>=6.0 <6.1` |
| vitest | 4.1.12 | `@cloudflare/vitest-plugin` and `@angular/build` both accept `^4.1.0` and `^5.0.0`; 5 is untried here |
| @cloudflare/vitest-plugin | 1.13.2 | The new name of `@cloudflare/vitest-pool-workers`, which gets no more updates |
| @nx/eslint-plugin | 24.2.1 | Holds the import-boundary rule; same version as nx |
| fast-check | 5.0.1 | Property tests |
| wrangler | 4.177.0 | Newest. Needs Node `>=22.19.0` |
| zod | 4.6.7 | Newest |
| @playwright/test | 1.65.1 | The version andrenewman.com uses |
| eslint, angular-eslint, typescript-eslint | 10.17.0, 22.9.0, 8.77.0 | `angular-eslint` accepts eslint `^9 \|\| ^10` |

Before raising TypeScript, read `@angular/build`'s peer range again.

Install scripts are off on the machine this was set up on (`ignore-scripts=true`). The Workers runtime's own install script has not run; its version check works without it.
