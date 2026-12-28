import type { Store } from './recent';

/** The visitor's choice of palette, kept in this browser. "system" follows the device. */
export const THEME_KEY = 'pantry.theme.v1';
export type Theme = 'system' | 'day' | 'night';

export const themeFrom = (value: string | null): Theme => (value === 'day' || value === 'night' ? value : 'system');

export function readTheme(store: Store): Theme {
  try {
    return themeFrom(store.getItem(THEME_KEY));
  } catch {
    return 'system';
  }
}

export function saveTheme(store: Store, theme: Theme): void {
  try {
    store.setItem(THEME_KEY, theme);
  } catch {
    // Storage is off or full: the choice lasts for this visit.
  }
}

/** The palettes read `data-theme` on <html>; without it they follow the device. */
export function showTheme(root: Pick<Element, 'setAttribute' | 'removeAttribute'>, theme: Theme): void {
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}
