import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeToggleComponent } from '../../shared/components/theme-toggle/theme-toggle.component';
import { MultasPanelComponent } from './multas-panel.component';

/** Acceso del administrador al panel de multas (`/admin/multas`). */
@Component({
  selector: 'app-admin-multas-page',
  standalone: true,
  imports: [RouterLink, ToastModule, MultasPanelComponent, ThemeToggleComponent],
  template: `
    <p-toast position="top-right" />
    <div
      class="min-h-screen bg-[#f8f9fa] font-sans text-slate-800 transition-colors dark:bg-slate-950 dark:text-slate-100"
    >
      <header
        class="sticky top-0 z-40 border-b border-slate-200 bg-white/90 px-4 py-3.5 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90 sm:px-8"
      >
        <div class="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <a
            routerLink="/admin"
            class="flex items-center gap-2 text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i>
            Panel administrativo
          </a>
          <div class="flex items-center gap-3">
            <app-theme-toggle variant="pill" />
            @if (usuario(); as u) {
              <span class="hidden text-xs font-bold text-slate-900 dark:text-slate-100 sm:inline"
                >{{ u.nombre }} {{ u.apellidos }}</span
              >
            }
            <span
              class="rounded-full bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-bold text-white dark:bg-slate-800 dark:text-slate-200 dark:ring-1 dark:ring-slate-700"
              >ADMIN</span
            >
          </div>
        </div>
      </header>
      <main class="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        <app-multas-panel />
      </main>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminMultasPageComponent {
  protected readonly usuario = inject(AuthService).currentUser;
}
