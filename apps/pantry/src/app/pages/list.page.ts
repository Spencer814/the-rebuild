import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, Injector, signal, viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { clean, LIMITS, textLength, type Category, type Item } from '@rebuild/pantry-contract';
import { linkFor, listIdFrom } from '../core/link';
import { ListStore, type Outcome } from '../core/list-store';
import { takeMark } from '../core/once';
import { LOCAL_STORE, PANTRY_API } from '../core/providers';
import { forget, remember } from '../core/recent';
import { errorText, fieldAtFault, NO_CATEGORY, said, waitText, type FailureCode } from '../core/wording';
import { ConfirmDialogComponent } from '../ui/confirm-dialog.component';
import { ItemRowComponent, type ItemEdit } from '../ui/item-row.component';
import { StatusLineComponent } from '../ui/status-line.component';
import { ThemeChoiceComponent } from '../ui/theme-choice.component';

interface Question {
  heading: string;
  body: string;
  confirmLabel: string;
}

/** One list: its items by category, the add form, and the list's settings. */
@Component({
  selector: 'pantry-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ItemRowComponent, StatusLineComponent, ConfirmDialogComponent, ThemeChoiceComponent],
  host: { '(window:focus)': 'refresh()', '(document:visibilitychange)': 'refresh()', '(focusout)': 'leftField()' },
  template: `
    <main class="page" #main>
      @let store = this.store();
      @let phase = store?.phase() ?? { kind: 'missing' };
      @switch (phase.kind) {
        @case ('loading') {
          <h1 tabindex="-1">Pantry</h1>
          <p role="status">Loading your list…</p>
        }
        @case ('missing') {
          <h1 tabindex="-1">This list was not found</h1>
          <p>It may have been deleted, or it was not used for {{ keepDays }} days. Check that the whole link was copied.</p>
          <p><a routerLink="/">Start a new list</a></p>
        }
        @case ('limited') {
          <h1 tabindex="-1">Too many requests</h1>
          <p>{{ wait(phase.retryAfter) }}</p>
          <button type="button" class="btn btn-primary" (click)="store?.load()">Try again</button>
        }
        @case ('offline') {
          <h1 tabindex="-1">No connection</h1>
          <p>Your list could not be loaded. Check your connection.</p>
          <button type="button" class="btn btn-primary" (click)="store?.load()">Try again</button>
        }
        @case ('failed') {
          <h1 tabindex="-1">Something went wrong</h1>
          <p>Your list could not be loaded.</p>
          <button type="button" class="btn btn-primary" (click)="store?.load()">Try again</button>
        }
        @case ('ready') {
          @if (store && store.view(); as view) {
            <header class="head">
              <h1 tabindex="-1">{{ view.list.name }}</h1>
              <button type="button" class="btn" (click)="copyLink()">Copy link</button>
            </header>

            @if (fresh()) {
              <p class="key-note">
                <strong>This link is the only key to this list.</strong> Anyone who has it can read and change it.
                Save it: there is no other way back.
              </p>
            }

            <pantry-status-line [said]="store.said()" />

            <form class="add" novalidate aria-labelledby="add-title" (submit)="add($event)">
              <h2 id="add-title">Add an item</h2>
              <div class="field">
                <label for="add-name">Name</label>
                <input
                  #addName id="add-name" type="text" autocomplete="off"
                  [attr.aria-invalid]="addFault() === 'name' ? 'true' : null"
                  [attr.aria-describedby]="addError() && addFault() !== 'note' ? 'add-error' : null"
                />
                @if (addFault() !== 'note' ? addError() : null; as message) {
                  <p class="error" id="add-error">{{ message }}</p>
                }
              </div>
              <div class="field">
                <label for="add-note">Note <span class="hint">(optional)</span></label>
                <input
                  #addNote id="add-note" type="text" autocomplete="off"
                  [attr.aria-invalid]="addFault() === 'note' ? 'true' : null"
                  [attr.aria-describedby]="addFault() === 'note' ? 'add-error' : null"
                />
                @if (addFault() === 'note' ? addError() : null; as message) {
                  <p class="error" id="add-error">{{ message }}</p>
                }
              </div>
              <div class="field">
                <label for="add-category">Category</label>
                <select #addCategory id="add-category">
                  <option value="">{{ noCategory }}</option>
                  @for (category of view.categories; track category.id) {
                    <option [value]="category.id">{{ category.name }}</option>
                  }
                </select>
              </div>
              <button type="submit" class="btn btn-primary">Add item</button>
            </form>

            @if (view.items.length === 0) {
              <p class="empty">Nothing on this list yet.</p>
            }

            @for (group of store.groups(); track group.category?.id ?? 'none') {
              @if (group.items.length > 0 || group.category) {
                <section class="group" [attr.aria-labelledby]="'group-' + (group.category?.id ?? 'none')">
                  <h2 [id]="'group-' + (group.category?.id ?? 'none')">{{ group.category?.name ?? noCategory }}</h2>
                  @if (group.items.length === 0) {
                    <p class="empty">Nothing in {{ group.category?.name }} yet.</p>
                  } @else {
                    <ul class="items">
                      @for (item of group.items; track item.id; let first = $first; let last = $last) {
                        <li>
                          <pantry-item-row
                            #row
                            [item]="item" [categories]="view.categories" [first]="first" [last]="last"
                            [failure]="rowFailure()?.id === item.id ? rowFailure()!.code : null"
                            (toggled)="store.setDone(item.id, $event)"
                            (moved)="move(row, item, $event)"
                            (deleted)="remove(item)"
                            (edited)="edit(row, item, $event)"
                          />
                        </li>
                      }
                    </ul>
                  }
                </section>
              }
            }

            <p class="bulk">
              <button
                type="button" class="btn" [attr.aria-disabled]="store.ticked() === 0 ? 'true' : null"
                (click)="removeTicked()"
              >Remove ticked items ({{ store.ticked() }})</button>
            </p>

            <details class="settings">
              <summary>List settings</summary>

              <form class="inline" novalidate (submit)="renameList($event, listName)">
                <div class="field">
                  <label for="list-name">List name</label>
                  <input #listName id="list-name" type="text" autocomplete="off" [value]="view.list.name"
                    [attr.aria-invalid]="settingsError()?.field === 'list' && settingsError()?.invalid ? 'true' : null"
                    [attr.aria-describedby]="settingsError()?.field === 'list' ? 'settings-error' : null" />
                </div>
                <button type="submit" class="btn">Rename list</button>
              </form>

              <h3>Categories</h3>
              @if (view.categories.length === 0) {
                <p class="empty">No categories yet.</p>
              }
              <ul class="categories">
                @for (category of view.categories; track category.id) {
                  <li>
                    <form class="inline" novalidate (submit)="renameCategory($event, category, field)">
                      <div class="field">
                        <label [for]="'category-' + category.id">Category name</label>
                        <input #field [id]="'category-' + category.id" type="text" autocomplete="off" [value]="category.name"
                          [attr.aria-invalid]="settingsError()?.field === category.id && settingsError()?.invalid ? 'true' : null"
                          [attr.aria-describedby]="settingsError()?.field === category.id ? 'settings-error' : null" />
                      </div>
                      <button type="submit" class="btn btn-small">Rename<span class="sr-only"> {{ category.name }}</span></button>
                      <button type="button" class="btn btn-small" (click)="deleteCategory(category)">
                        Delete<span class="sr-only"> category {{ category.name }}</span>
                      </button>
                    </form>
                  </li>
                }
              </ul>
              <form class="inline" novalidate (submit)="addCategoryNamed($event, newCategory)">
                <div class="field">
                  <label for="new-category">New category</label>
                  <input #newCategory id="new-category" type="text" autocomplete="off"
                    [attr.aria-invalid]="settingsError()?.field === 'new' && settingsError()?.invalid ? 'true' : null"
                    [attr.aria-describedby]="settingsError()?.field === 'new' ? 'settings-error' : null" />
                </div>
                <button type="submit" class="btn">Add category</button>
              </form>
              @if (settingsError(); as error) {
                <p class="error" id="settings-error">{{ error.message }}</p>
              }

              <h3>Delete</h3>
              <p>Deleting removes the list for everyone who has the link.</p>
              <button type="button" class="btn btn-danger" (click)="deleteList()">Delete this list</button>
            </details>
          }
        }
      }

      <pantry-confirm-dialog
        id="confirm" [heading]="question().heading" [body]="question().body" [confirmLabel]="question().confirmLabel"
      />
      <pantry-theme-choice />
    </main>
  `,
})
export class ListPage {
  private readonly api = inject(PANTRY_API);
  private readonly local = inject(LOCAL_STORE);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly injector = inject(Injector);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });

  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private readonly dialog = viewChild.required(ConfirmDialogComponent);
  private readonly addName = viewChild<ElementRef<HTMLInputElement>>('addName');
  private readonly addNote = viewChild<ElementRef<HTMLInputElement>>('addNote');
  private readonly addCategory = viewChild<ElementRef<HTMLSelectElement>>('addCategory');

  protected readonly keepDays = LIMITS.keepDays;
  protected readonly noCategory = NO_CATEGORY;
  protected readonly store = signal<ListStore | null>(null);
  /** True on the visit that made the list: the "only key" note is shown once. */
  protected readonly fresh = signal(false);
  protected readonly addError = signal<string | null>(null);
  protected readonly addFault = signal<'name' | 'note' | null>(null);
  /** The settings field a change was sent from ('list', 'new' or a category's id) and why it was refused. */
  protected readonly settingsError = signal<{ field: string; message: string; invalid: boolean } | null>(null);
  protected readonly rowFailure = signal<{ id: string; code: FailureCode } | null>(null);
  protected readonly question = signal<Question>({ heading: '', body: '', confirmLabel: '' });

  private readonly listName = computed(() => this.store()?.view()?.list.name ?? null);

  constructor() {
    // A new id in the address means a different list: start over with its own store.
    effect(() => {
      const id = listIdFrom(this.fragment() ?? '');
      if (id === null) return this.store.set(null);
      const store = new ListStore(this.api, id);
      this.store.set(store);
      this.fresh.set(takeMark('fresh'));
      void store.load().then(() => this.focusHeading());
    });

    // The tab's title and this browser's "recent lists" follow the list's name.
    effect(() => {
      const name = this.listName();
      const store = this.store();
      if (name === null || store === null) return;
      this.title.setTitle(`${name}: Pantry`);
      remember(this.local, { id: store.listId, name });
    });
  }

  private afterRender(work: () => void): void {
    afterNextRender(work, { injector: this.injector });
  }

  private focusHeading(): void {
    this.afterRender(() => this.main().nativeElement.querySelector<HTMLElement>('h1')?.focus());
  }

  /** Focus an item's checkbox, or the add form's name field when there is no such item. */
  private focusItem(id: string | null): void {
    this.afterRender(() => {
      const box = id === null ? null : this.main().nativeElement.querySelector<HTMLElement>(`[data-item="${id}"] input[type="checkbox"]`);
      (box ?? this.addName()?.nativeElement)?.focus();
    });
  }

  /** True while the visitor is typing in a field: a refresh then would replace what they see. */
  private typing(): boolean {
    const active = globalThis.document?.activeElement;
    return active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement
      ? active.type !== 'checkbox'
      : false;
  }

  /** Ask for changes made elsewhere. While the visitor is typing it is put off, not dropped. */
  protected refresh(): void {
    if (globalThis.document?.visibilityState === 'hidden') return;
    if (this.typing()) return this.store()?.defer();
    void this.store()?.refresh();
  }

  /** Focus left something. Once it has landed outside a field, run a refresh that was put off. */
  protected leftField(): void {
    setTimeout(() => {
      if (!this.typing()) void this.store()?.settle();
    });
  }

  protected wait(seconds: number | null): string {
    return waitText(seconds);
  }

  private check(name: string, note = ''): FailureCode | null {
    if (textLength(name) === 0) return 'name_required';
    if (textLength(name) > LIMITS.nameMax) return 'name_too_long';
    if (textLength(note) > LIMITS.noteMax) return 'note_too_long';
    return null;
  }

  private why(outcome: Outcome): string | null {
    if (outcome.ok || outcome.failure === null) return null;
    const { code, fields, retryAfter } = outcome.failure;
    if (code === 'rate_limited') return `Too many changes at once. ${waitText(retryAfter)}`;
    return errorText(fields['name'] ?? fields['note'] ?? code);
  }

  protected async copyLink(): Promise<void> {
    const store = this.store();
    if (store === null) return;
    try {
      await navigator.clipboard.writeText(linkFor(location.origin, store.listId));
      store.announce(said.linkCopied());
    } catch {
      store.announce(said.linkNotCopied());
    }
  }

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    const store = this.store();
    const nameField = this.addName()?.nativeElement;
    const noteField = this.addNote()?.nativeElement;
    if (store === null || nameField === undefined || noteField === undefined) return;

    const name = clean(nameField.value);
    const note = clean(noteField.value);
    const problem = this.check(name, note);
    if (problem !== null) {
      this.addError.set(errorText(problem));
      this.addFault.set(fieldAtFault(problem));
      return (problem === 'note_too_long' ? noteField : nameField).focus();
    }
    const categoryId = this.addCategory()?.nativeElement.value || null;
    const outcome = await store.addItem(name, note, categoryId);
    this.addError.set(this.why(outcome));
    const refused = outcome.failure;
    this.addFault.set(fieldAtFault(refused?.fields['name'] ?? refused?.fields['note'] ?? refused?.code));
    if (outcome.ok) {
      nameField.value = '';
      noteField.value = '';
    }
    nameField.focus();
  }

  protected async edit(row: ItemRowComponent, item: Item, change: ItemEdit): Promise<void> {
    const outcome = await this.store()?.editItem(item.id, change.name, change.note, change.categoryId);
    if (outcome === undefined) return;
    if (outcome.ok) {
      this.rowFailure.set(null);
      // A move to another category draws the row again elsewhere, so find it by id.
      if (change.categoryId === item.categoryId) row.closeEdit();
      else this.focusItem(item.id);
      return;
    }
    const failure = outcome.failure;
    if (failure !== null) this.rowFailure.set({ id: item.id, code: failure.fields['name'] ?? failure.fields['note'] ?? failure.code });
    row.focus('input[type="text"]');
  }

  protected async move(row: ItemRowComponent, item: Item, step: -1 | 1): Promise<void> {
    const store = this.store();
    if (store === null) return;
    await store.move(item.id, step);
    // Moving a row in the page drops focus, so put it back: on the same button, or on the other
    // one when the item has reached that end.
    const ids = store.groups().find((group) => (group.category?.id ?? null) === item.categoryId)?.items.map((i) => i.id) ?? [];
    const at = ids.indexOf(item.id);
    const atEnd = step === -1 ? at === 0 : at === ids.length - 1;
    const button = (step === -1) !== atEnd ? 'up' : 'down';
    row.focus(`[data-action="${button}"]`);
  }

  protected async remove(item: Item): Promise<void> {
    const outcome = await this.store()?.deleteItem(item.id);
    if (outcome?.ok) this.focusItem(outcome.focusItem);
  }

  private ask(question: Question): Promise<boolean> {
    this.question.set(question);
    return new Promise((resolve) => this.afterRender(() => void this.dialog().ask().then(resolve)));
  }

  protected async removeTicked(): Promise<void> {
    const store = this.store();
    const count = store?.ticked() ?? 0;
    if (store === null || count === 0) return;
    const sure = await this.ask({
      heading: 'Remove ticked items?',
      body: `${count} ticked ${count === 1 ? 'item' : 'items'} will be removed for everyone who has the link. This cannot be undone.`,
      confirmLabel: 'Remove',
    });
    if (sure) await store.removeTicked();
  }

  /** Show a settings error, or clear it. The field is marked invalid only for a fault in what was typed. */
  private settingsProblem(key: string, code: FailureCode | undefined, message: string | null, field: HTMLInputElement): void {
    this.settingsError.set(message === null ? null : { field: key, message, invalid: fieldAtFault(code) !== null });
    if (message !== null) field.focus();
  }

  private answered(key: string, outcome: Outcome | undefined, field: HTMLInputElement): void {
    const failure = outcome?.failure;
    const message = outcome === undefined ? null : this.why(outcome);
    this.settingsProblem(key, failure?.fields['name'] ?? failure?.code, message, field);
  }

  protected async renameList(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const name = clean(field.value);
    const problem = this.check(name);
    if (problem !== null) return this.settingsProblem('list', problem, errorText(problem), field);
    const outcome = await this.store()?.renameList(name);
    this.answered('list', outcome, field);
  }

  protected async addCategoryNamed(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const name = clean(field.value);
    const problem = this.check(name);
    if (problem !== null) return this.settingsProblem('new', problem, errorText(problem), field);
    const outcome = await this.store()?.addCategory(name);
    this.answered('new', outcome, field);
    if (outcome?.ok) field.value = '';
    field.focus();
  }

  protected async renameCategory(event: Event, category: Category, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const name = clean(field.value);
    const problem = this.check(name);
    if (problem !== null) return this.settingsProblem(category.id, problem, errorText(problem), field);
    if (name === category.name) return this.settingsError.set(null);
    const outcome = await this.store()?.renameCategory(category.id, name);
    this.answered(category.id, outcome, field);
  }

  protected async deleteCategory(category: Category): Promise<void> {
    const sure = await this.ask({
      heading: `Delete the category ${category.name}?`,
      body: `Its items stay on the list, under ${NO_CATEGORY}.`,
      confirmLabel: 'Delete category',
    });
    if (!sure) return;
    await this.store()?.deleteCategory(category.id);
    // The button that opened the dialog is gone with its category, so give focus a place to land.
    this.afterRender(() => this.main().nativeElement.querySelector<HTMLElement>('#new-category')?.focus());
  }

  protected async deleteList(): Promise<void> {
    const store = this.store();
    if (store === null) return;
    const sure = await this.ask({
      heading: 'Delete this list?',
      body: 'The list and everything on it will be deleted for everyone who has the link. This cannot be undone.',
      confirmLabel: 'Delete list',
    });
    if (!sure) return;
    const outcome = await store.deleteList();
    if (!outcome.ok) return;
    forget(this.local, store.listId);
    await this.router.navigate(['/'], { state: { deleted: true } });
  }
}
