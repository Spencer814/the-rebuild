import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { clean, LIMITS, textLength } from '@rebuild/pantry-contract';
import type { Failure } from '../core/api';
import { LIST_PATH } from '../core/link';
import { takeMark } from '../core/once';
import { LOCAL_STORE, PANTRY_API } from '../core/providers';
import { forget, forgetAll, readRecent } from '../core/recent';
import { SAMPLE } from '../core/sample';
import { errorText, fieldAtFault, waitText, type FailureCode } from '../core/wording';
import { ThemeChoiceComponent } from '../ui/theme-choice.component';

/** The first page: name a list, try a sample, or go back to a list this browser has opened. */
@Component({
  selector: 'pantry-start-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ThemeChoiceComponent],
  template: `
    <main class="page">
      <h1 #heading tabindex="-1">Pantry</h1>
      <p class="lede">A shared grocery list with no account. Start a list, then send its link to anyone who shops with you.</p>

      <form class="start" novalidate (submit)="start($event, name.value)">
        <div class="field">
          <label for="list-name">List name</label>
          <input
            #name id="list-name" type="text" autocomplete="off"
            [attr.aria-invalid]="error() && badName() ? 'true' : null" [attr.aria-describedby]="error() ? 'list-name-error' : null"
          />
          @if (error(); as message) {
            <p class="error" id="list-name-error">{{ message }}</p>
          }
        </div>
        <button type="submit" class="btn btn-primary" [attr.aria-disabled]="working() ? 'true' : null">Start list</button>
      </form>

      <p><button type="button" class="link-btn" [attr.aria-disabled]="working() ? 'true' : null" (click)="trySample()">Try a sample list</button></p>
      <p class="status" role="status">{{ progress() }}</p>

      @if (recent().length > 0) {
        <section aria-labelledby="recent-title">
          <h2 id="recent-title">Lists opened on this device</h2>
          <p class="note">Kept in this browser only. Anyone using this browser can open these.</p>
          <ul class="recent">
            @for (list of recent(); track list.id) {
              <li>
                <a [href]="linkTo(list.id)">{{ list.name }}</a>
                <button type="button" class="btn btn-small" (click)="forgetOne(list.id)">
                  Forget<span class="sr-only"> {{ list.name }}</span>
                </button>
              </li>
            }
          </ul>
          <button type="button" class="btn btn-small" (click)="forgetEvery()">Forget all</button>
        </section>
      }

      <section aria-labelledby="privacy-title" class="privacy">
        <h2 id="privacy-title">What Pantry keeps</h2>
        <p>
          The list's name, its categories, its items and their notes, which items are ticked, and the day the list was
          made and last used. Nothing else: no name, no address, no cookie.
        </p>
        <p>
          A list is deleted {{ keepDays }} days after it was last used, or at once when you delete it. A deleted list
          can remain in a backup for up to 7 more days.
        </p>
        <p>The link is the only key to a list. Anyone who has it can read and change the list.</p>
      </section>

      <pantry-theme-choice />
    </main>
  `,
})
export class StartPage {
  private readonly api = inject(PANTRY_API);
  private readonly store = inject(LOCAL_STORE);
  private readonly router = inject(Router);
  private readonly nameField = viewChild.required<ElementRef<HTMLInputElement>>('name');

  protected readonly keepDays = LIMITS.keepDays;
  protected readonly recent = signal(readRecent(this.store));
  protected readonly working = signal(false);
  protected readonly progress = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly badName = signal(false);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    // Arriving here from "Delete this list": say that it worked, and give focus a place to land.
    if (takeMark('deleted')) {
      this.progress.set('List deleted.');
      afterNextRender(() => this.heading().nativeElement.focus());
    }
  }

  protected linkTo(id: string): string {
    return `${LIST_PATH}#${id}`;
  }

  protected forgetOne(id: string): void {
    this.recent.set(forget(this.store, id));
  }

  protected forgetEvery(): void {
    this.recent.set(forgetAll(this.store));
  }

  private show(code: FailureCode, retryAfter: number | null = null): void {
    this.error.set(code === 'rate_limited' ? `Too many new lists at once. ${waitText(retryAfter)}` : errorText(code));
    this.badName.set(fieldAtFault(code) === 'name');
    this.progress.set('');
    this.nameField().nativeElement.focus();
  }

  private fail(failure: Failure): void {
    this.show(failure.fields['name'] ?? failure.code, failure.retryAfter);
  }

  /** Open a list and say, once, that its link is the only key. */
  private open(id: string): Promise<boolean> {
    return this.router.navigate([LIST_PATH], { fragment: id, state: { fresh: true } });
  }

  protected async start(event: Event, typed: string): Promise<void> {
    event.preventDefault();
    if (this.working()) return;
    const name = clean(typed);
    if (textLength(name) === 0) return this.show('name_required');
    if (textLength(name) > LIMITS.nameMax) return this.show('name_too_long');

    this.error.set(null);
    this.working.set(true);
    this.progress.set('Starting your list…');
    const result = await this.api.createList(name);
    this.working.set(false);
    if (!result.ok) return this.fail(result.failure);
    await this.open(result.value.id);
  }

  /** Make a real list from made-up items. If a step fails partway, the list still opens with what was saved. */
  protected async trySample(): Promise<void> {
    if (this.working()) return;
    this.error.set(null);
    this.working.set(true);
    this.progress.set('Making a sample list…');
    const list = await this.api.createList(SAMPLE.name);
    if (!list.ok) {
      this.working.set(false);
      return this.fail(list.failure);
    }
    const id = list.value.id;
    build: {
      for (const group of SAMPLE.categories) {
        const category = await this.api.addCategory(id, group.name);
        if (!category.ok) break build;
        for (const item of group.items) {
          const added = await this.api.addItem(id, { name: item.name, note: item.note, categoryId: category.value.id });
          if (!added.ok) break build;
        }
      }
      for (const item of SAMPLE.loose) {
        const added = await this.api.addItem(id, { name: item.name, note: item.note, categoryId: null });
        if (!added.ok) break build;
      }
    }
    this.working.set(false);
    await this.open(id);
  }
}
