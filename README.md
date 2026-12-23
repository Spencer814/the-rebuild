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
- `libs/testing/`: helpers used by tests only.

## Rules

- An app imports its own code and shared libraries, never another app.
- A contract library imports nothing but zod.
- Browser code never imports Worker code; Worker code never imports Angular.
- Text from a visitor or a service is shown as text, never as HTML.
- Nothing is installed from, or copied out of, the 2015 to 2017 repositories.

## Versions

Node 24.18.0 (`.nvmrc`). Package versions are pinned in `package.json`; `docs/versions.md` says why two of them are not the newest.

Nothing is installed yet. Commands are added here when they exist and have been run.
