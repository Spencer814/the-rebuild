/** Reads a one-time mark from history state and removes it, because a reload keeps that state. */
export function takeMark(name: 'fresh' | 'deleted'): boolean {
  const state = (globalThis.history?.state ?? null) as Record<string, unknown> | null;
  if (state?.[name] !== true) return false;
  globalThis.history.replaceState({ ...state, [name]: false }, '');
  return true;
}
