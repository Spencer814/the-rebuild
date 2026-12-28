import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, parseColor } from './contrast';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

type Tokens = Record<string, string>;

/** The declarations between the markers of the block called `name`. */
function block(name: string): Tokens {
  const end = name.startsWith('more:') ? '/more' : '/palette';
  const found = new RegExp(`/\\* ${name} \\*/([\\s\\S]*?)/\\* ${end} \\*/`).exec(css)?.[1];
  if (found === undefined) throw new Error(`No block called ${name} in tokens.css`);
  const tokens: Tokens = {};
  for (const [, key = '', value = ''] of found.matchAll(/(--[a-z0-9-]+|color-scheme):\s*([^;]+);/g)) tokens[key] = value.trim();
  return tokens;
}

const TEXT_MIN = 5.6;
const MORE_TEXT_MIN = 7;
const NON_TEXT_MIN = 3;

const SURFACES = ['--bg', '--bg-2', '--surface', '--surface-2'];
/** Foreground and the backgrounds it is allowed on. */
const TEXT_PAIRS: [string, string[]][] = [
  ['--text', SURFACES],
  ['--muted', SURFACES],
  ['--accent', SURFACES],
  ['--signal', SURFACES],
  ['--on-accent', ['--accent-fill']],
  ['--on-signal', ['--signal']],
];
const NON_TEXT_PAIRS: [string, string[]][] = [
  ['--focus', SURFACES],
  ['--control', SURFACES],
  ['--accent-line', SURFACES],
];

const palettes = {
  day: block('palette:day'),
  night: block('palette:night'),
};
const more = {
  day: { ...palettes.day, ...block('more:day') },
  night: { ...palettes.night, ...block('more:night') },
};

function lowest(tokens: Tokens, pairs: [string, string[]][]): { pair: string; ratio: number } {
  let worst = { pair: '', ratio: Infinity };
  for (const [front, backs] of pairs) {
    for (const back of backs) {
      // A missing token is an empty string, which contrast() refuses.
      const ratio = contrast(tokens[front] ?? '', tokens[back] ?? '');
      if (ratio < worst.ratio) worst = { pair: `${front} on ${back}`, ratio };
    }
  }
  return worst;
}

describe('tokens.css', () => {
  it('holds the same 16 color tokens in both palettes', () => {
    expect(Object.keys(palettes.day).sort()).toEqual(Object.keys(palettes.night).sort());
    expect(Object.keys(palettes.day).filter((key) => key.startsWith('--'))).toHaveLength(16);
  });

  it('gives Night the same values from the system setting as from an explicit choice', () => {
    expect(block('palette:night-system')).toEqual(palettes.night);
    expect(block('more:night-system')).toEqual(block('more:night'));
  });

  it('restates in Night every token that Day changes for more contrast', () => {
    // Day's rule is on plain :root, so it also matches a Night page; Night must set each of those tokens itself.
    expect(Object.keys(block('more:night'))).toEqual(expect.arrayContaining(Object.keys(block('more:day'))));
  });

  it('declares the color scheme that matches each palette', () => {
    expect(palettes.day['color-scheme']).toBe('light');
    expect(palettes.night['color-scheme']).toBe('dark');
  });

  for (const name of ['day', 'night'] as const) {
    it(`${name}: every text pair reaches ${TEXT_MIN}:1`, () => {
      const worst = lowest(palettes[name], TEXT_PAIRS);
      expect(worst.ratio, worst.pair).toBeGreaterThanOrEqual(TEXT_MIN);
    });

    it(`${name}: focus rings, control borders and accent lines reach ${NON_TEXT_MIN}:1`, () => {
      const worst = lowest(palettes[name], NON_TEXT_PAIRS);
      expect(worst.ratio, worst.pair).toBeGreaterThanOrEqual(NON_TEXT_MIN);
    });

    it(`${name}, more contrast: every text pair reaches ${MORE_TEXT_MIN}:1`, () => {
      const worst = lowest(more[name], TEXT_PAIRS);
      expect(worst.ratio, worst.pair).toBeGreaterThanOrEqual(MORE_TEXT_MIN);
    });

    it(`${name}, more contrast: non-text pairs still reach ${NON_TEXT_MIN}:1`, () => {
      const worst = lowest(more[name], [...NON_TEXT_PAIRS, ['--line', SURFACES]]);
      expect(worst.ratio, worst.pair).toBeGreaterThanOrEqual(NON_TEXT_MIN);
    });
  }
});

describe('contrast', () => {
  it('gives 21 for black on white and 1 for a color on itself', () => {
    expect(contrast('#000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#1e56a0', '#1e56a0')).toBe(1);
  });

  it('refuses a color it cannot read, and a see-through one', () => {
    expect(() => parseColor('tomato')).toThrow();
    expect(() => contrast('rgb(0 0 0 / 0.5)', '#fff')).toThrow();
  });
});
