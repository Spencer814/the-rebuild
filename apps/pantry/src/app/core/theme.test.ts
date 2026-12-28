import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTheme, saveTheme, showTheme, THEME_KEY } from './theme';

function memory(start: Record<string, string> = {}) {
  const kept = { ...start };
  return { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) };
}

describe('theme', () => {
  it('follows the device until a palette is chosen, and keeps the choice', () => {
    const store = memory();
    expect(readTheme(store)).toBe('system');
    saveTheme(store, 'night');
    expect(readTheme(store)).toBe('night');
  });

  it('reads anything else, or storage that refuses, as the device', () => {
    expect(readTheme(memory({ [THEME_KEY]: 'purple' }))).toBe('system');
    const off = { getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('off'); } };
    expect(readTheme(off)).toBe('system');
    expect(() => saveTheme(off, 'day')).not.toThrow();
  });

  it('marks the root only for a chosen palette', () => {
    const marks = new Map<string, string>();
    const root = { setAttribute: (n: string, v: string) => void marks.set(n, v), removeAttribute: (n: string) => void marks.delete(n) };
    showTheme(root, 'day');
    expect(marks.get('data-theme')).toBe('day');
    showTheme(root, 'system');
    expect(marks.has('data-theme')).toBe(false);
  });
});

describe('the script that runs before the styles', () => {
  const script = readFileSync(new URL('../../../public/theme.js', import.meta.url), 'utf8');

  function run(getItem: (key: string) => string | null): string | undefined {
    const marks = new Map<string, string>();
    const root = { setAttribute: (name: string, value: string) => void marks.set(name, value) };
    new Function('localStorage', 'document', script)({ getItem }, { documentElement: root });
    return marks.get('data-theme');
  }

  it('reads the same key as the app and marks only a chosen palette', () => {
    for (const saved of ['day', 'night']) expect(run((key) => (key === THEME_KEY ? saved : null))).toBe(saved);
    for (const saved of [null, 'system', 'purple']) expect(run(() => saved)).toBeUndefined();
    expect(run(() => { throw new Error('off'); })).toBeUndefined();
  });

  it('is a plain blocking script in the head', () => {
    const index = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const head = index.slice(0, index.indexOf('</head>'));
    expect(head).toContain('<script src="theme.js"></script>');
  });
});
