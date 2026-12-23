# Versions

Checked with `npm view` on 23 December 2026.

| Package | Pin | Reason |
| --- | --- | --- |
| nx, @nx/angular | 24.2.1 | `@nx/angular` accepts Angular `>= 21.0.0 < 23.0.0` |
| @angular/core | 22.3.4 | Newest inside that range. Needs Node `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0` |
| @angular/cli, @angular/build | 22.3.2 | Newest |
| typescript | 6.0.3 | Not the newest (7.1.2): `@angular/build` 22.3.2 needs `>=6.0 <6.1` |
| vitest | 4.1.12 | Not the newest (5.1.2): `@cloudflare/vitest-pool-workers` 0.23.0 needs `^4.1.0` |
| wrangler | 4.177.0 | Newest. Needs Node `>=22.19.0` |
| zod | 4.6.7 | Newest |
| @playwright/test | 1.65.1 | The version andrenewman.com uses |
| eslint, angular-eslint, typescript-eslint | 10.17.0, 22.9.0, 8.77.0 | `angular-eslint` accepts eslint `^9 \|\| ^10` |

Before raising TypeScript or vitest, read the two peer ranges again.
