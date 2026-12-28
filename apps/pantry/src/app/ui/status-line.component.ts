import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import type { Said } from '../core/list-store';
import { createSpeaker } from '../core/speaker';

/**
 * The one place results are announced. A polite status region: a screen reader reads each new
 * line without moving focus. It is also on screen, so sighted visitors get the same confirmation.
 */
@Component({
  selector: 'pantry-status-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p class="status" role="status">{{ shown() }}</p>`,
})
export class StatusLineComponent {
  readonly said = input.required<Said>();
  protected readonly shown = signal('');

  constructor() {
    const speaker = createSpeaker((text) => this.shown.set(text));
    effect(() => speaker.say(this.said().text));
    inject(DestroyRef).onDestroy(() => speaker.stop());
  }
}
