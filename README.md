# The Rebuild

Six small apps that redo ideas from 2015 to 2017 with today's practice: tests that can fail, checked input, stated limits, and accessibility from the start. Each app is built, tested and deployed alone.

| App | Status |
| --- | --- |
| Pantry | Planned |
| Media Explorer | Planned |
| Sketchroom | Planned |
| CivicLens | Planned |
| Tablecraft | Planned |
| Worldwise | Planned |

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

Nothing is installed yet. Commands are added here when they exist and have been run.

## Pantry size budget

`apps/pantry/project.json` limits the initial JavaScript and CSS to 700 kB (warning) and 800 kB (error), raw size. Decided 25 December 2026: the first real production build measured 671.78 kB raw (660.47 kB of JavaScript, 140.42 kB of it transferred, plus 11.32 kB of CSS); the earlier 250 and 400 kB figures were guesses made before anything was built. Do not raise the limits again without asking. Follow-up before Pantry goes public: zod was about a third of an unminified development build (755 kB of 2.2 MB; its minified share is unproven) and `zod/mini` could cut it; not changed.

