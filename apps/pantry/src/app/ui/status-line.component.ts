import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import type { Said } from '../core/list-store';

/** How long to wait after the last change before speaking, so a burst of changes is heard as one line. */
export const SPEAK_AFTER_MS = 500;

/**
 * The one place results are announced. A polite status region: a screen reader reads each new
 * line without moving focus. It is also on screen, so sighted visitors get the same confirmation.
 */
@Component({
  selector: 'pantry-status-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p class="status" role="status">{{ shown() }}</p>`,
  styles: `
    .status {
      min-height: 1.65em;
      margin: 0;
      color: var(--muted);
      font-size: var(--step--1);
    }
  `,
})
export class StatusLineComponent {
  readonly said = input.required<Said>();
  protected readonly shown = signal('');

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const { text } = this.said();
      clearTimeout(timer);
      if (text === '') return;
      // Clearing first makes a repeated sentence a change, so it is read again.
      this.shown.set('');
      timer = setTimeout(() => this.shown.set(text), SPEAK_AFTER_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
