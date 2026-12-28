import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeMark } from './once';

function historyWith(state: unknown) {
  const history = { state, replaceState: (next: unknown) => (history.state = next) };
  vi.stubGlobal('history', history);
  return history;
}

describe('takeMark', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('answers yes once and leaves the rest of the state alone', () => {
    const history = historyWith({ fresh: true, navigationId: 1 });
    expect(takeMark('fresh')).toBe(true);
    expect(takeMark('fresh')).toBe(false);
    expect(history.state).toEqual({ fresh: false, navigationId: 1 });
  });

  it('answers no without a mark', () => {
    for (const state of [null, {}, { deleted: false }]) {
      historyWith(state);
      expect(takeMark('deleted')).toBe(false);
    }
  });
});
