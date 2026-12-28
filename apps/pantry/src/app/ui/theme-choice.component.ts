import { ChangeDetectionStrategy, Component, DOCUMENT, inject, signal } from '@angular/core';
import { LOCAL_STORE } from '../core/providers';
import { readTheme, saveTheme, showTheme, themeFrom } from '../core/theme';

/** The palette choice at the foot of both pages. It applies the kept choice as soon as a page shows. */
@Component({
  selector: 'pantry-theme-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="theme">
      <label for="theme">Theme</label>
      <select #choice id="theme" (change)="choose(choice.value)">
        <option value="system" [selected]="theme() === 'system'">Same as this device</option>
        <option value="day" [selected]="theme() === 'day'">Day</option>
        <option value="night" [selected]="theme() === 'night'">Night</option>
      </select>
    </p>
  `,
})
export class ThemeChoiceComponent {
  private readonly store = inject(LOCAL_STORE);
  private readonly root = inject(DOCUMENT).documentElement;
  protected readonly theme = signal(readTheme(this.store));

  constructor() {
    showTheme(this.root, this.theme());
  }

  protected choose(value: string): void {
    const theme = themeFrom(value);
    this.theme.set(theme);
    saveTheme(this.store, theme);
    showTheme(this.root, theme);
  }
}
