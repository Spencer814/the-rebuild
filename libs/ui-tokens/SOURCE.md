# Where these tokens come from

`libs/ui-tokens` is a copy of the colors, type and shape of andrenewman.com. It is a copy, not a link: neither repository imports the other, so neither can break the other. To update it, read the site's files again at a newer commit, change the values here, and change the commit below.

## Source

| | |
|---|---|
| Repository | `andrenewman-site` |
| Commit | `92107f0c24351e37c960242354c36a05de08e9f2` (`master`, 23 December 2026) |
| Files read | `src/styles/global.css`, `src/styles/fonts.css` |
| Font packages | `@fontsource-variable/piazzolla`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`, each 5.3.0 |

## What is copied

- **Colors, Day and Night** (`src/tokens.css`): `--bg`, `--bg-2`, `--surface`, `--surface-2`, `--text`, `--muted`, `--line`, `--control`, `--accent`, `--accent-fill`, `--accent-line`, `--on-accent`, `--signal`, `--on-signal`, `--focus`, `--shadow`, and each palette's `color-scheme`.
- **More contrast**: the values the site gives `--muted`, `--line`, `--accent` and `--signal` when the system asks for more contrast.
- **Type**: `--display`, `--font`, `--mono` with the site's fallback lists; the eight sizes `--step--2` to `--step-5`; `--measure`.
- **Shape and motion**: `--radius`, `--ease`, `--dur`.
- **Font faces** (`src/fonts.css`): the Latin face of each family and the four sized fallback faces, with the site's figures.
- **Element defaults** (`src/base.css`): box sizing, body text, heading and paragraph rules, link underlines, the 3px focus ring, `.mono`, `.sr-only`.

## What is new here, not copied

- `--space-1` to `--space-7` and `--target`. The site writes its gaps as plain `rem` values and has no spacing tokens.
- The `forced-colors` rule for the focus ring.

## What differs from the site

- **Starting palette.** The site starts on Night. Apps start from the system setting: dark gives Night, anything else gives Day. `data-theme="day"` or `data-theme="night"` on `<html>` wins over the system.
- **More contrast.** The site marks five of these values `!important` to outrank its team colors. Apps have no team colors, so the marks are gone, and the tokens whose value did not change are not repeated, except Night's `--accent`, which is restated so Day's value cannot reach a Night page.
- **Reduced motion.** The site has its own Motion switch. Apps follow the system setting only.
- **Headings** use `--display` by default; on the site each heading class sets it.
- **Languages.** Latin faces only. The site also loads Latin Extended, Greek and Vietnamese faces for its five languages.

## What is left out

`--scrim`, `--glow`, every `--gl-*` color, `--soccer-ball`, `--depth`, the `--z-*` layers, `--bar-h`, `--header-h`, `--rail-w`, team colors, and every component rule. Those belong to the site's pitch, header and 3D scene.

## Font files

Copied unchanged from the packages above. All three families are under the SIL Open Font License 1.1; each license text sits beside the fonts.

| File | SHA-256 | License |
|---|---|---|
| `fonts/piazzolla-latin-opsz-normal.woff2` | `68a923967d95c2be7dd1bea73162f8050b67ce628fc8e12af1d9f0f5bfa37bac` | `fonts/OFL-piazzolla.txt` |
| `fonts/inter-latin-wght-normal.woff2` | `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62` | `fonts/OFL-inter.txt` |
| `fonts/jetbrains-mono-latin-wght-normal.woff2` | `18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e` | `fonts/OFL-jetbrains-mono.txt` |

## Checks

`src/tokens.test.ts` recomputes contrast from `src/tokens.css`: text pairs at 5.6:1 (7:1 with more contrast), focus rings, control borders and accent lines at 3:1, in both palettes. It also fails if Night's two copies differ. These are computed ratios; what a browser paints is checked by each app's browser tests.
