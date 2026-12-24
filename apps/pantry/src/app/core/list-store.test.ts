import type { Item, ListView } from '@rebuild/pantry-contract';
import { describe, expect, it, vi } from 'vitest';
import type { Failure, PantryApi, Result } from './api';
import { ListStore } from './list-store';

const LIST_ID = 'AbCdEfGhIjKlMnOpQrStUv';
const DAIRY = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function startView(): ListView {
  return {
    list: { id: LIST_ID, name: 'Groceries', version: 3 },
    categories: [{ id: DAIRY, name: 'Dairy' }],
    items: [
      { id: id(1), categoryId: DAIRY, name: 'Milk', note: '', done: false },
      { id: id(2), categoryId: DAIRY, name: 'Butter', note: '', done: false },
      { id: id(3), categoryId: DAIRY, name: 'Yogurt', note: '', done: false },
    ],
  };
}

const ok = <T>(value: T, version: number | null = 4): Result<T> => ({ ok: true, value, version });
const no = (code: Failure['code'], retryAfter: number | null = null): Result<never> => ({
  ok: false,
  failure: { code, fields: {}, retryAfter },
});

/** A stand-in API: every call is a spy that fails the test if it is used without being set up. */
function fakeApi(): { [K in keyof PantryApi]: ReturnType<typeof vi.fn> } {
  const unexpected = (name: string) =>
    vi.fn(async () => {
      throw new Error(`api.${name} was called but the test did not expect it`);
    });
  return {
    createList: unexpected('createList'),
    getList: unexpected('getList'),
    renameList: unexpected('renameList'),
    deleteList: unexpected('deleteList'),
    addItem: unexpected('addItem'),
    changeItem: unexpected('changeItem'),
    deleteItem: unexpected('deleteItem'),
    reorder: unexpected('reorder'),
    removeTicked: unexpected('removeTicked'),
    addCategory: unexpected('addCategory'),
    renameCategory: unexpected('renameCategory'),
    deleteCategory: unexpected('deleteCategory'),
  };
}

async function loaded() {
  const api = fakeApi();
  api.getList.mockResolvedValueOnce(ok(startView(), 3));
  const store = new ListStore(api as unknown as PantryApi, LIST_ID);
  await store.load();
  return { api, store };
}

const names = (store: ListStore) => store.view()?.items.map((item) => item.name);

describe('ListStore', () => {
  it('loads the list and shows it', async () => {
    const { store } = await loaded();
    expect(store.phase()).toEqual({ kind: 'ready' });
    expect(names(store)).toEqual(['Milk', 'Butter', 'Yogurt']);
  });

  it.each([
    ['not_found', { kind: 'missing' }],
    ['rate_limited', { kind: 'limited', retryAfter: 30 }],
    ['offline', { kind: 'offline' }],
    ['unexpected', { kind: 'failed' }],
  ] as const)('shows the right state when the first load answers %s', async (code, phase) => {
    const api = fakeApi();
    api.getList.mockResolvedValueOnce(no(code, code === 'rate_limited' ? 30 : null));
    const store = new ListStore(api as unknown as PantryApi, LIST_ID);
    await store.load();
    expect(store.phase()).toEqual(phase);
    expect(store.view()).toBeNull();
  });

  it('adds an item at the end, keeps the new version, and says where it went', async () => {
    const { api, store } = await loaded();
    const eggs: Item = { id: id(4), categoryId: DAIRY, name: 'Eggs', note: '', done: false };
    api.addItem.mockResolvedValueOnce(ok(eggs, 4));
    const outcome = await store.addItem('Eggs', '', DAIRY);

    expect(outcome.ok).toBe(true);
    expect(api.addItem).toHaveBeenCalledWith(LIST_ID, { name: 'Eggs', note: '', categoryId: DAIRY });
    expect(names(store)).toEqual(['Milk', 'Butter', 'Yogurt', 'Eggs']);
    expect(store.view()?.list.version).toBe(4);
    expect(store.said().text).toBe('Eggs added to Dairy.');
  });

  it('does not show an item the server refused, and hands the failure back for the form', async () => {
    const { api, store } = await loaded();
    api.addItem.mockResolvedValueOnce(no('list_full'));
    const outcome = await store.addItem('Eggs', '', null);

    expect(outcome.ok).toBe(false);
    expect(outcome.failure?.code).toBe('list_full');
    expect(names(store)).toEqual(['Milk', 'Butter', 'Yogurt']);
    expect(store.said().text).toContain('was not saved');
  });

  it('shows a tick at once and puts it back when the server refuses', async () => {
    const { api, store } = await loaded();
    let answer: (result: Result<Item>) => void = () => undefined;
    api.changeItem.mockReturnValueOnce(new Promise<Result<Item>>((resolve) => (answer = resolve)));

    const pending = store.setDone(id(1), true);
    expect(store.view()?.items[0]?.done).toBe(true);
    expect(store.busy()).toBe(true);

    answer(no('offline'));
    const outcome = await pending;
    expect(outcome.ok).toBe(false);
    expect(store.view()?.items[0]?.done).toBe(false);
    expect(store.busy()).toBe(false);
    expect(store.said().text).toBe('The tick on Milk was not saved. No connection. Your change was not saved.');
  });

  it('removes the right item by id and names the next one for focus', async () => {
    const { api, store } = await loaded();
    api.deleteItem.mockResolvedValue(ok(null, 4));

    const first = await store.deleteItem(id(1));
    expect(api.deleteItem).toHaveBeenLastCalledWith(LIST_ID, id(1));
    expect(first.focusItem).toBe(id(2));
    expect(names(store)).toEqual(['Butter', 'Yogurt']);

    const second = await store.deleteItem(id(3));
    expect(second.focusItem).toBe(id(2));
    expect(names(store)).toEqual(['Butter']);

    const last = await store.deleteItem(id(2));
    expect(last.focusItem).toBeNull();
    expect(names(store)).toEqual([]);
  });

  it('keeps an item whose delete failed', async () => {
    const { api, store } = await loaded();
    api.deleteItem.mockResolvedValueOnce(no('rate_limited', 30));
    const outcome = await store.deleteItem(id(1));
    expect(outcome.ok).toBe(false);
    expect(names(store)).toEqual(['Milk', 'Butter', 'Yogurt']);
    expect(store.said().text).toContain('Wait 30 seconds');
  });

  it('sends the whole new order of the category when an item moves, and says its new place', async () => {
    const { api, store } = await loaded();
    const view = startView();
    const reordered = [view.items[1], view.items[0], view.items[2]].filter((item): item is Item => item !== undefined);
    api.reorder.mockResolvedValueOnce(ok({ items: reordered }, 4));

    await store.move(id(2), -1);
    expect(api.reorder).toHaveBeenCalledWith(LIST_ID, { categoryId: DAIRY, itemIds: [id(2), id(1), id(3)] });
    expect(names(store)).toEqual(['Butter', 'Milk', 'Yogurt']);
    expect(store.said().text).toBe('Butter moved up, now 1 of 3.');
  });

  it('sends nothing when the item is already at that end', async () => {
    const { api, store } = await loaded();
    const up = await store.move(id(1), -1);
    const down = await store.move(id(3), 1);
    expect(up.ok && down.ok).toBe(true);
    expect(api.reorder).not.toHaveBeenCalled();
    expect(names(store)).toEqual(['Milk', 'Butter', 'Yogurt']);
  });

  it('reloads the list when the server says the order no longer matches', async () => {
    const { api, store } = await loaded();
    const newer = startView();
    newer.items = newer.items.slice(0, 2);
    newer.list.version = 9;
    api.reorder.mockResolvedValueOnce(no('order_mismatch'));
    api.getList.mockResolvedValueOnce(ok(newer, 9));

    const outcome = await store.move(id(2), 1);
    expect(outcome.ok).toBe(false);
    expect(names(store)).toEqual(['Milk', 'Butter']);
    expect(store.view()?.list.version).toBe(9);
  });

  it('asks only for newer changes on refresh, and says nothing when there are none', async () => {
    const { api, store } = await loaded();
    api.getList.mockResolvedValueOnce({ ok: true, unchanged: true });
    await store.refresh();
    expect(api.getList).toHaveBeenLastCalledWith(LIST_ID, 3);
    expect(store.said().text).toBe('');
  });

  it('puts a refresh off while a change of its own is on its way, then runs it once', async () => {
    const { api, store } = await loaded();
    let answer: (result: Result<Item>) => void = () => undefined;
    api.changeItem.mockReturnValueOnce(new Promise<Result<Item>>((resolve) => (answer = resolve)));
    api.getList.mockResolvedValue({ ok: true, unchanged: true });
    const pending = store.setDone(id(1), true);

    await store.refresh();
    await store.refresh();
    expect(api.getList).toHaveBeenCalledTimes(1); // the first load only

    answer(ok({ ...startView().items[0], done: true } as Item, 4));
    await pending;
    await vi.waitFor(() => expect(api.getList).toHaveBeenCalledTimes(2));
    expect(api.getList).toHaveBeenLastCalledWith(LIST_ID, 4); // asks from the version its own change made
  });

  it('runs a refresh that was put off for typing when the visitor leaves the field, and only once', async () => {
    const { api, store } = await loaded();
    const newer = startView();
    newer.list.version = 8;
    newer.items = newer.items.slice(0, 1);
    api.getList.mockResolvedValueOnce(ok(newer, 8));

    store.defer();
    expect(api.getList).toHaveBeenCalledTimes(1); // nothing yet: the visitor is typing

    await store.settle();
    expect(api.getList).toHaveBeenCalledTimes(2);
    expect(names(store)).toEqual(['Milk']);
    expect(store.said().text).toBe('List updated with changes from another device.');

    await store.settle();
    expect(api.getList).toHaveBeenCalledTimes(2); // nothing owed any more
  });

  it('runs a put-off refresh after the next saved change, without waiting for the field to be left', async () => {
    const { api, store } = await loaded();
    api.renameList.mockResolvedValueOnce(ok({ id: LIST_ID, name: 'Weekend', version: 4 }, 4));
    api.getList.mockResolvedValue({ ok: true, unchanged: true });

    store.defer();
    await store.renameList('Weekend');
    await vi.waitFor(() => expect(api.getList).toHaveBeenCalledTimes(2));
  });

  it('owes nothing when no refresh was put off', async () => {
    const { api, store } = await loaded();
    await store.settle();
    expect(api.getList).toHaveBeenCalledTimes(1);
  });

  it('shows "missing" when a refresh finds the list gone', async () => {
    const { api, store } = await loaded();
    api.getList.mockResolvedValueOnce(no('not_found'));
    await store.refresh();
    expect(store.phase()).toEqual({ kind: 'missing' });
    expect(store.view()).toBeNull();
  });

  it('says the same sentence twice as two separate turns', async () => {
    const { api, store } = await loaded();
    api.removeTicked.mockResolvedValue(ok({ removed: 0 }, 4));
    await store.removeTicked();
    const first = store.said();
    await store.removeTicked();
    expect(store.said().text).toBe(first.text);
    expect(store.said().turn).toBe(first.turn + 1);
  });
});
