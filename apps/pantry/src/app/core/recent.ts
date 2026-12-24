import { z } from 'zod';

/** Lists opened in this browser, newest first. Kept in this browser only; the server has no such list. */
export const RECENT_KEY = 'pantry.recent.v1';
export const RECENT_MAX = 5;

const Recent = z.array(
  z.strictObject({ id: z.string().regex(/^[A-Za-z0-9_-]{22}$/), name: z.string().max(200) }),
);
export type RecentList = z.infer<typeof Recent>[number];

/** The two calls the page needs from `localStorage`. Either may throw: storage can be off or full. */
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is remembered. Anything unreadable or not in the expected shape counts as nothing. */
export function readRecent(store: Store): RecentList[] {
  try {
    const raw = store.getItem(RECENT_KEY);
    if (raw === null) return [];
    const parsed = Recent.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function write(store: Store, lists: RecentList[]): RecentList[] {
  try {
    store.setItem(RECENT_KEY, JSON.stringify(lists));
  } catch {
    // Storage is off or full: the page still works, it only forgets.
  }
  return lists;
}

/** Put a list first, without repeating it, and keep the newest five. */
export function remember(store: Store, list: RecentList): RecentList[] {
  const others = readRecent(store).filter((entry) => entry.id !== list.id);
  return write(store, [list, ...others].slice(0, RECENT_MAX));
}

export function forget(store: Store, id: string): RecentList[] {
  return write(store, readRecent(store).filter((entry) => entry.id !== id));
}

export function forgetAll(store: Store): RecentList[] {
  return write(store, []);
}
