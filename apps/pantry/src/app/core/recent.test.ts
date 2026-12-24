import { describe, expect, it } from 'vitest';
import { RECENT_KEY, forget, forgetAll, readRecent, remember, type Store } from './recent';

const id = (letter: string) => letter.repeat(22);

function memory(initial: Record<string, string> = {}): Store & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('recent lists', () => {
  it('puts the newest first and never repeats a list', () => {
    const store = memory();
    remember(store, { id: id('a'), name: 'Groceries' });
    remember(store, { id: id('b'), name: 'Party' });
    const out = remember(store, { id: id('a'), name: 'Groceries, renamed' });
    expect(out).toEqual([
      { id: id('a'), name: 'Groceries, renamed' },
      { id: id('b'), name: 'Party' },
    ]);
    expect(readRecent(store)).toEqual(out);
  });

  it('keeps five', () => {
    const store = memory();
    for (const letter of 'abcdefg') remember(store, { id: id(letter), name: letter });
    expect(readRecent(store).map((list) => list.name)).toEqual(['g', 'f', 'e', 'd', 'c']);
  });

  it('forgets one, and all', () => {
    const store = memory();
    remember(store, { id: id('a'), name: 'A' });
    remember(store, { id: id('b'), name: 'B' });
    expect(forget(store, id('b'))).toEqual([{ id: id('a'), name: 'A' }]);
    expect(forgetAll(store)).toEqual([]);
    expect(readRecent(store)).toEqual([]);
  });

  it('reads nothing from a value that is broken or in the wrong shape', () => {
    expect(readRecent(memory({ [RECENT_KEY]: '{not json' }))).toEqual([]);
    expect(readRecent(memory({ [RECENT_KEY]: '[{"id":"short","name":"x"}]' }))).toEqual([]);
    expect(readRecent(memory({ [RECENT_KEY]: '[{"id":"' + id('a') + '","name":"x","extra":1}]' }))).toEqual([]);
  });

  it('still answers when storage throws', () => {
    const broken: Store = {
      getItem: () => {
        throw new Error('storage is off');
      },
      setItem: () => {
        throw new Error('storage is off');
      },
    };
    expect(readRecent(broken)).toEqual([]);
    expect(remember(broken, { id: id('a'), name: 'A' })).toEqual([{ id: id('a'), name: 'A' }]);
  });
});
