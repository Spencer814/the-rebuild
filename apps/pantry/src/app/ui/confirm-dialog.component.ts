import { ChangeDetectionStrategy, Component, ElementRef, input, viewChild } from '@angular/core';

/**
 * "Are you sure?" as a native dialog. The browser traps focus inside it, closes it on Escape,
 * and puts focus back on the button that opened it.
 */
@Component({
  selector: 'pantry-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="confirm" [attr.aria-labelledby]="id() + '-title'" (close)="closed()">
      <h2 [id]="id() + '-title'">{{ heading() }}</h2>
      <p>{{ body() }}</p>
      <form method="dialog" class="actions">
        <button type="submit" value="cancel" class="btn">Cancel</button>
        <button type="submit" value="confirm" class="btn btn-danger">{{ confirmLabel() }}</button>
      </form>
    </dialog>
  `,
  styles: `
    .confirm {
      max-width: min(28rem, calc(100vw - 2rem));
      padding: var(--space-5);
      border: 1px solid var(--control);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      box-shadow: var(--shadow);
    }
    .confirm::backdrop { background: rgb(0 0 0 / 0.55); }
    h2 { font-size: var(--step-3); margin-bottom: var(--space-3); }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: flex-end; }
  `,
})
export class ConfirmDialogComponent {
  /** Unique on the page: it names the dialog's heading. */
  readonly id = input.required<string>();
  readonly heading = input.required<string>();
  readonly body = input.required<string>();
  readonly confirmLabel = input.required<string>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private answer: ((confirmed: boolean) => void) | null = null;

  /** Open the dialog and wait for the answer. Escape and Cancel both answer no. */
  ask(): Promise<boolean> {
    const element = this.dialog().nativeElement;
    element.returnValue = 'cancel';
    element.showModal();
    return new Promise<boolean>((resolve) => (this.answer = resolve));
  }

  protected closed(): void {
    this.answer?.(this.dialog().nativeElement.returnValue === 'confirm');
    this.answer = null;
  }
}
