import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ThemeService } from '../../../core/theme/theme.service';

/** Botón accesible para alternar entre modo claro y modo oscuro en los portales autenticados. */
@Component({
  selector: 'app-theme-toggle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      data-testid="theme-toggle"
      (click)="themeService.toggleTheme()"
      [attr.aria-pressed]="themeService.isDark()"
      [attr.aria-label]="themeService.isDark() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
      [title]="themeService.isDark() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
      [class]="
        variant() === 'icon'
          ? 'flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700'
          : 'inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-100/90 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200/80 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
      "
    >
      @if (themeService.isDark()) {
        <i class="pi pi-sun text-xs text-amber-400" aria-hidden="true"></i>
        @if (variant() === 'pill') {
          <span class="hidden sm:inline">Claro</span>
        }
      } @else {
        <i class="pi pi-moon text-xs text-indigo-600" aria-hidden="true"></i>
        @if (variant() === 'pill') {
          <span class="hidden sm:inline">Oscuro</span>
        }
      }
    </button>
  `,
})
export class ThemeToggleComponent {
  protected readonly themeService = inject(ThemeService);
  readonly variant = input<'pill' | 'icon'>('pill');
}
