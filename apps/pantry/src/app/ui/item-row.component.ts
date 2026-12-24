import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, input, output, signal,
} from '@angular/core';
import { clean, LIMITS, textLength, type Category, type Item } from '@rebuild/pantry-contract';
import { errorText, NO_CATEGORY, type FailureCode } from '../core/wording';

export interface ItemEdit {
  name: string;
  note: string;
  categoryId: string | null;
}

/**
 * One item: a checkbox named by the item, its note, and four buttons that each say which item
 * they act on. "Rename" swaps the row for a small form, where the category can be changed too.
 * The row decides nothing: it reports what was asked and the page calls the store.
 */
@Component({
  selector: 'pantry-item-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-item]': 'item().id' },
  template: `
    @if (!editing()) {
      <div class="row">
        <label class="tick">
          <input type="checkbox" [checked]="item().done" (change)="toggled.emit(!item().done)" />
          <span class="name" [class.done]="item().done">{{ item().name }}</span>
        </label>
        @if (item().note !== '') {
          <p class="note">{{ item().note }}</p>
        }
        <div class="actions">
          <button type="button" class="btn btn-small" data-action="rename" (click)="startEdit()">
            Rename<span class="sr-only"> {{ item().name }}</span>
          </button>
          <button
            type="button" class="btn btn-small" data-action="up"
            [attr.aria-disabled]="first() ? 'true' : null" (click)="first() || moved.emit(-1)"
          >
            <span aria-hidden="true">↑</span><span class="sr-only">Move {{ item().name }} up</span>
          </button>
          <button
            type="button" class="btn btn-small" data-action="down"
            [attr.aria-disabled]="last() ? 'true' : null" (click)="last() || moved.emit(1)"
          >
            <span aria-hidden="true">↓</span><span class="sr-only">Move {{ item().name }} down</span>
          </button>
          <button type="button" class="btn btn-small" data-action="delete" (click)="deleted.emit()">
            Delete<span class="sr-only"> {{ item().name }}</span>
          </button>
        </div>
      </div>
    } @else {
      <form class="edit" novalidate (submit)="save($event, name.value, note.value, category.value)">
        <div class="field">
          <label [for]="fieldId('name')">Name</label>
          <input
            #name type="text" [id]="fieldId('name')" [value]="item().name" autocomplete="off"
            [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? fieldId('error') : null"
          />
          @if (error(); as message) {
            <p class="error" [id]="fieldId('error')">{{ message }}</p>
          }
        </div>
        <div class="field">
          <label [for]="fieldId('note')">Note <span class="hint">(optional)</span></label>
          <input #note type="text" [id]="fieldId('note')" [value]="item().note" autocomplete="off" />
        </div>
        <div class="field">
          <label [for]="fieldId('category')">Category</label>
          <select #category [id]="fieldId('category')">
            <option value="" [selected]="item().categoryId === null">{{ noCategory }}</option>
            @for (option of categories(); track option.id) {
              <option [value]="option.id" [selected]="option.id === item().categoryId">{{ option.name }}</option>
            }
          </select>
        </div>
        <div class="actions">
          <button type="submit" class="btn btn-primary">Save<span class="sr-only"> {{ item().name }}</span></button>
          <button type="button" class="btn" (click)="cancelEdit()">Cancel</button>
        </div>
      </form>
    }
  `,
  styles: `
    :host { display: block; padding: var(--space-3) 0; border-bottom: 1px solid var(--line); }
    .row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2) var(--space-4); align-items: center; }
    .tick { display: flex; align-items: center; gap: var(--space-3); min-height: var(--target); cursor: pointer; }
    .tick input { flex: none; width: 1.5rem; height: 1.5rem; accent-color: var(--accent-fill); }
    .name { overflow-wrap: anywhere; }
    .name.done { text-decoration: line-through; color: var(--muted); }
    .note { grid-column: 1; margin: 0 0 0 calc(1.5rem + var(--space-3)); color: var(--muted); font-size: var(--step--1); overflow-wrap: anywhere; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .row .actions { grid-column: 2; grid-row: 1; }
    .edit { display: grid; gap: var(--space-3); }
    .field { display: grid; gap: var(--space-1); }
    .hint { color: var(--muted); font-size: var(--step--1); }
    .error { margin: 0; color: var(--signal); font-size: var(--step--1); }
    @media (max-width: 34rem) {
      .row { grid-template-columns: minmax(0, 1fr); }
      .row .actions { grid-column: 1; grid-row: auto; }
    }
  `,
})
export class ItemRowComponent {
  readonly item = input.required<Item>();
  readonly categories = input.required<Category[]>();
  readonly first = input.required<boolean>();
  readonly last = input.required<boolean>();
  /** Set by the page when a save was refused; shown beside the name. */
  readonly failure = input<FailureCode | null>(null);

  readonly toggled = output<boolean>();
  readonly moved = output<-1 | 1>();
  readonly deleted = output<void>();
  readonly edited = output<ItemEdit>();

  protected readonly noCategory = NO_CATEGORY;
  protected readonly editing = signal(false);
  private readonly localError = signal<FailureCode | null>(null);
  protected readonly error = computed(() => {
    const code = this.localError() ?? this.failure();
    return code === null ? null : errorText(code);
  });

  protected fieldId(part: string): string {
    return `item-${this.item().id}-${part}`;
  }

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  /** Put focus on a control in this row once the row has been drawn again. */
  focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  protected startEdit(): void {
    this.localError.set(null);
    this.editing.set(true);
    this.focus('input[type="text"]');
  }

  protected cancelEdit(): void {
    this.closeEdit();
  }

  /** Leave the form and return focus to "Rename". The page calls this once a save worked. */
  closeEdit(): void {
    this.editing.set(false);
    this.focus('[data-action="rename"]');
  }

  protected save(event: Event, name: string, note: string, categoryId: string): void {
    event.preventDefault();
    const cleaned = clean(name);
    let problem: FailureCode | null = null;
    if (textLength(cleaned) === 0) problem = 'name_required';
    else if (textLength(cleaned) > LIMITS.nameMax) problem = 'name_too_long';
    else if (textLength(clean(note)) > LIMITS.noteMax) problem = 'note_too_long';
    this.localError.set(problem);
    if (problem !== null) return this.focus('input[type="text"]');
    this.edited.emit({ name: cleaned, note: clean(note), categoryId: categoryId === '' ? null : categoryId });
  }
}
