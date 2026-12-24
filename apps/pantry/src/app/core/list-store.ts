import { computed, signal } from '@angular/core';
import type { Item, ListView } from '@rebuild/pantry-contract';
import type { Failure, PantryApi } from './api';
import { groups, moved, neighborOf, tickedCount, withOrder } from './order';
import { errorText, said, waitText } from './wording';

/** Where the page is with the list it was asked to show. */
export type Phase =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'missing' }
  | { kind: 'limited'; retryAfter: number | null }
  | { kind: 'offline' }
  | { kind: 'failed' };

/** One line for the status region. `turn` changes every time, so the same words can be said twice. */
export interface Said {
  text: string;
  turn: number;
}

/** What an action tells its caller: whether it worked, and which item should take focus next. */
export interface Outcome {
  ok: boolean;
  /** The failure, for a form that shows it beside a field. */
  failure: Failure | null;
  /** Item id to focus, when the action decides that (delete, move at an end). */
  focusItem: string | null;
}

const WORKED: Outcome = { ok: true, failure: null, focusItem: null };

/**
 * The open list and every change to it. One instance per list page.
 * A change is sent first and shown when the server confirms it, except a tick, which shows at once
 * and goes back if the server refuses. After each change the store holds the server's new version,
 * so a later refresh can ask "anything newer than this?".
 */
export class ListStore {
  readonly phase = signal<Phase>({ kind: 'loading' });
  readonly view = signal<ListView | null>(null);
  readonly said = signal<Said>({ text: '', turn: 0 });
  /** True while a change is on its way, so the page can hold back a refresh. */
  readonly busy = signal(false);

  readonly groups = computed(() => {
    const view = this.view();
    return view === null ? [] : groups(view);
  });
  readonly ticked = computed(() => {
    const view = this.view();
    return view === null ? 0 : tickedCount(view);
  });

  private turn = 0;

  constructor(
    private readonly api: PantryApi,
    readonly listId: string,
  ) {}

  /** Say something that is not the result of a list change, such as "Link copied." */
  announce(text: string): void {
    this.say(text);
  }

  private say(text: string): void {
    this.turn += 1;
    this.said.set({ text, turn: this.turn });
  }

  private failed(what: string, failure: Failure): Outcome {
    if (failure.code === 'not_found' && this.view() === null) this.phase.set({ kind: 'missing' });
    const why = failure.code === 'rate_limited' ? `Too many changes at once. ${waitText(failure.retryAfter)}` : errorText(failure.code);
    this.say(said.notSaved(what, why));
    return { ok: false, failure, focusItem: null };
  }

  private patch(change: (view: ListView) => ListView, version: number | null): void {
    const view = this.view();
    if (view === null) return;
    const next = change(view);
    this.view.set(version === null ? next : { ...next, list: { ...next.list, version } });
  }

  private categoryName(categoryId: string | null): string | null {
    if (categoryId === null) return null;
    return this.view()?.categories.find((category) => category.id === categoryId)?.name ?? null;
  }

  private item(itemId: string): Item | null {
    return this.view()?.items.find((item) => item.id === itemId) ?? null;
  }

  private idsIn(categoryId: string | null): string[] {
    const group = this.groups().find((g) => (g.category?.id ?? null) === categoryId);
    return group?.items.map((item) => item.id) ?? [];
  }

  /** Changes on their way. Two can overlap (a tick while a rename saves), so this is a count, not a flag. */
  private inFlight = 0;

  private async run<T>(work: () => Promise<T>): Promise<T> {
    this.inFlight += 1;
    this.busy.set(true);
    try {
      return await work();
    } finally {
      this.inFlight -= 1;
      this.busy.set(this.inFlight > 0);
      if (this.inFlight === 0 && this.owed) void this.refresh();
    }
  }

  /** True when a refresh was asked for and put off, so it is still owed. */
  private owed = false;

  /** Put a refresh off until later: the visitor is typing. `refresh()` or the next saved change pays it. */
  defer(): void {
    this.owed = true;
  }

  /** Run the refresh that was put off, if there is one. The page calls this when the visitor leaves a field. */
  settle(): Promise<void> {
    return this.owed ? this.refresh() : Promise.resolve();
  }

  /** First load of the list. */
  async load(): Promise<void> {
    this.phase.set({ kind: 'loading' });
    const result = await this.api.getList(this.listId);
    if ('unchanged' in result) return;
    if (result.ok) {
      this.view.set(result.value);
      this.phase.set({ kind: 'ready' });
      return;
    }
    const { code, retryAfter } = result.failure;
    if (code === 'not_found') this.phase.set({ kind: 'missing' });
    else if (code === 'rate_limited' || code === 'daily_cap') this.phase.set({ kind: 'limited', retryAfter });
    else if (code === 'offline') this.phase.set({ kind: 'offline' });
    else this.phase.set({ kind: 'failed' });
  }

  /**
   * Ask for changes made elsewhere. Quiet when nothing changed or the request fails: a refresh that
   * could not run is not the visitor's problem. While a change of our own is on its way it is put
   * off, and runs as soon as that change is done, so the page never stays out of date.
   */
  async refresh(): Promise<void> {
    const view = this.view();
    if (view === null) return;
    if (this.busy()) {
      this.owed = true;
      return;
    }
    this.owed = false;
    const result = await this.api.getList(this.listId, view.list.version);
    if ('unchanged' in result) return;
    if (!result.ok) {
      if (result.failure.code === 'not_found') {
        this.view.set(null);
        this.phase.set({ kind: 'missing' });
      }
      return;
    }
    if (this.busy()) {
      // A change of our own started while we waited: this answer may be older than it. Ask again after.
      this.owed = true;
      return;
    }
    this.view.set(result.value);
    this.say(said.updated());
  }

  /** Reload after a change whose effect the page cannot work out for itself. */
  private async reload(): Promise<void> {
    const result = await this.api.getList(this.listId);
    if (!('unchanged' in result) && result.ok) this.view.set(result.value);
  }

  addItem(name: string, note: string, categoryId: string | null): Promise<Outcome> {
    return this.run(async () => {
      const result = await this.api.addItem(this.listId, { name, note, categoryId });
      if (!result.ok) return this.failed('The item', result.failure);
      const item = result.value;
      this.patch((view) => ({ ...view, items: [...view.items, item] }), result.version);
      this.say(said.added(item.name, this.categoryName(item.categoryId)));
      return WORKED;
    });
  }

  /** Tick or untick. Shown at once; put back if the server refuses. */
  setDone(itemId: string, done: boolean): Promise<Outcome> {
    return this.run(async () => {
      const before = this.item(itemId);
      if (before === null) return WORKED;
      const show = (value: boolean) =>
        this.patch((view) => ({ ...view, items: view.items.map((i) => (i.id === itemId ? { ...i, done: value } : i)) }), null);
      show(done);
      const result = await this.api.changeItem(this.listId, itemId, { done });
      if (!result.ok) {
        show(before.done);
        return this.failed(`The tick on ${before.name}`, result.failure);
      }
      this.patch((view) => view, result.version);
      this.say(done ? said.ticked(before.name) : said.unticked(before.name));
      return WORKED;
    });
  }

  /** Rename, change the note, or move to another category: whichever of the three differ. */
  editItem(itemId: string, name: string, note: string, categoryId: string | null): Promise<Outcome> {
    return this.run(async () => {
      const before = this.item(itemId);
      if (before === null) return WORKED;
      const result = await this.api.changeItem(this.listId, itemId, { name, note, categoryId });
      if (!result.ok) return this.failed(before.name, result.failure);
      const after = result.value;
      if (after.categoryId === before.categoryId) {
        this.patch((view) => ({ ...view, items: view.items.map((i) => (i.id === itemId ? after : i)) }), result.version);
      } else {
        // A moved item goes last in its new category.
        this.patch((view) => ({ ...view, items: [...view.items.filter((i) => i.id !== itemId), after] }), result.version);
      }
      if (after.categoryId !== before.categoryId) this.say(said.movedTo(after.name, this.categoryName(after.categoryId)));
      else if (after.name !== before.name) this.say(said.renamed(before.name, after.name));
      else this.say(said.noteSaved(after.name));
      return WORKED;
    });
  }

  deleteItem(itemId: string): Promise<Outcome> {
    return this.run(async () => {
      const before = this.item(itemId);
      if (before === null) return WORKED;
      const focusItem = neighborOf(this.idsIn(before.categoryId), itemId);
      const result = await this.api.deleteItem(this.listId, itemId);
      if (!result.ok && result.failure.code !== 'not_found') return this.failed(`Deleting ${before.name}`, result.failure);
      // Already gone on the server counts as deleted here too.
      this.patch((view) => ({ ...view, items: view.items.filter((i) => i.id !== itemId) }), result.ok ? result.version : null);
      this.say(said.deleted(before.name));
      return { ok: true, failure: null, focusItem };
    });
  }

  /** Move one place up (-1) or down (+1) within its category. At an end, nothing is sent. */
  move(itemId: string, step: -1 | 1): Promise<Outcome> {
    return this.run(async () => {
      const item = this.item(itemId);
      if (item === null) return WORKED;
      const itemIds = moved(this.idsIn(item.categoryId), itemId, step);
      if (itemIds === null) return WORKED;
      const result = await this.api.reorder(this.listId, { categoryId: item.categoryId, itemIds });
      if (!result.ok) {
        if (result.failure.code === 'order_mismatch') await this.reload();
        return this.failed(`Moving ${item.name}`, result.failure);
      }
      this.patch((view) => withOrder(view, item.categoryId, result.value.items.map((i) => i.id)), result.version);
      this.say(said.moved(item.name, step === -1 ? 'up' : 'down', itemIds.indexOf(itemId) + 1, itemIds.length));
      return WORKED;
    });
  }

  removeTicked(): Promise<Outcome> {
    return this.run(async () => {
      const result = await this.api.removeTicked(this.listId);
      if (!result.ok) return this.failed('Removing ticked items', result.failure);
      this.patch((view) => ({ ...view, items: view.items.filter((i) => !i.done) }), result.version);
      this.say(said.removedTicked(result.value.removed));
      return WORKED;
    });
  }

  renameList(name: string): Promise<Outcome> {
    return this.run(async () => {
      const result = await this.api.renameList(this.listId, name);
      if (!result.ok) return this.failed('The new list name', result.failure);
      const list = result.value;
      this.patch((view) => ({ ...view, list }), result.version);
      this.say(said.listRenamed(list.name));
      return WORKED;
    });
  }

  /** Delete the whole list now. The caller leaves the page when this works. */
  deleteList(): Promise<Outcome> {
    return this.run(async () => {
      const result = await this.api.deleteList(this.listId);
      if (!result.ok && result.failure.code !== 'not_found') return this.failed('Deleting the list', result.failure);
      this.view.set(null);
      this.phase.set({ kind: 'missing' });
      return WORKED;
    });
  }

  addCategory(name: string): Promise<Outcome> {
    return this.run(async () => {
      const result = await this.api.addCategory(this.listId, name);
      if (!result.ok) return this.failed('The category', result.failure);
      const category = result.value;
      this.patch((view) => ({ ...view, categories: [...view.categories, category] }), result.version);
      this.say(said.categoryAdded(category.name));
      return WORKED;
    });
  }

  renameCategory(categoryId: string, name: string): Promise<Outcome> {
    return this.run(async () => {
      const before = this.categoryName(categoryId) ?? '';
      const result = await this.api.renameCategory(this.listId, categoryId, name);
      if (!result.ok) return this.failed('The new category name', result.failure);
      const category = result.value;
      this.patch(
        (view) => ({ ...view, categories: view.categories.map((c) => (c.id === categoryId ? category : c)) }),
        result.version,
      );
      this.say(said.categoryRenamed(before, category.name));
      return WORKED;
    });
  }

  /** Delete a category. Its items stay, uncategorized; their new order comes from the server. */
  deleteCategory(categoryId: string): Promise<Outcome> {
    return this.run(async () => {
      const name = this.categoryName(categoryId) ?? '';
      const result = await this.api.deleteCategory(this.listId, categoryId);
      if (!result.ok && result.failure.code !== 'not_found') return this.failed('Deleting the category', result.failure);
      await this.reload();
      this.say(said.categoryDeleted(name));
      return WORKED;
    });
  }
}
