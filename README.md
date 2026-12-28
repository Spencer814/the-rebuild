# The Rebuild

Six small apps that redo ideas from 2015 to 2017 with today's practice: tests that can fail, checked input, stated limits, and accessibility from the start. Each app is built, tested and deployed alone.

| App | Status |
| --- | --- |
| Pantry | In development: a shared shopping list with no accounts. The page, the Worker API and the browser tests are written and pass locally; not deployed yet. |
| Tablecraft | Started: the rules library (money in whole cents, even and weighted splits, an event log) and its tests. No app yet. |
| Worldwise | Started: a draft schema for quiz question sets and one four-question soccer set, unreviewed. No app yet. |
| Media Explorer | Planned |
| Sketchroom | Planned |
| CivicLens | Planned |

## Layout

- `apps/<name>/`: an Angular app.
- `apps/<name>-api/`: its Cloudflare Worker, where an app needs one (routes under `/api/` only).
- `libs/<name>-contract/`: the Zod schemas both sides share.
- `libs/ui-tokens/`: colors, type and fonts, copied from andrenewman.com with the source commit recorded.
- `libs/testing/`: helpers used by tests only. Not made yet: Pantry's helpers are in `apps/pantry-api/test/` and Tablecraft's in `libs/tablecraft-rules/src/testing.ts`; it is made when a second app needs the same one.

## Rules

- An app imports its own code and shared libraries, never another app.
- A contract library imports nothing but zod.
- Browser code never imports Worker code; Worker code never imports Angular.
- Text from a visitor or a service is shown as text, never as HTML.
- Nothing is installed from, or copied out of, the 2015 to 2017 repositories.

## Versions

Node 24.18.0 (`.nvmrc`). Package versions are pinned in `package.json`; `docs/versions.md` gives the reason for each pin.

## Commands

| Command | What it does | Run |
| --- | --- | --- |
| `npm install --ignore-scripts` | Installs the pinned packages with install scripts off. | Yes |
| `npm run lint` | ESLint on every project, including the module-boundary rules above. | Yes |
| `npm run typecheck`, `npm run test`, `npm run build` | Type check, unit tests (Vitest) and the Pantry build for every project. Pantry's Worker tests run in the Workers runtime against the real database migrations. | Each project's own check has been run and passes; the `npm run` form for all projects at once has not |
| `npm run gate` | Lint, type check, tests and build in order. This is what CI runs. | Not yet end to end; the first CI run will be the first |
| `npx playwright test -c apps/pantry/e2e/playwright.config.ts --workers=1` | Pantry's browser tests in Chromium, Firefox and WebKit, against the built page and a local Worker with a local database. Needs the Playwright browsers (`npx playwright install`). | Yes |

## Pantry size budget

`apps/pantry/project.json` limits the initial JavaScript and CSS to 700 kB (warning) and 800 kB (error), raw size. The first production build measured 671.78 kB raw: 660.47 kB of JavaScript (140.42 kB transferred) and 11.32 kB of CSS. The limits sit just above that measurement; the earlier 250 kB and 400 kB figures were guesses made before anything was built. A change that raises them should say why here.

Known follow-up: zod was about a third of an unminified development build (755 kB of 2.2 MB; its minified share is unmeasured), and `zod/mini` could cut it. Not done.

## Pantry accessibility testing

Pantry's accessibility checks use axe through Playwright. In Chromium and WebKit every rule runs on every section. In Firefox six rules are left out (`aria-allowed-attr`, `aria-conditional-attr`, `aria-prohibited-attr`, `nested-interactive`, `label-content-name-mismatch`, `target-size`), because the Firefox that Playwright 1.65.1 ships (159.0, build 1572) crashes its page when axe runs them over a `<section aria-labelledby>`, which the app uses for named regions. This is a known gap in the tests, not a full accessibility pass in Firefox. The list in `apps/pantry/e2e/accessibility.spec.ts` is to be removed when a newer Firefox build passes.
