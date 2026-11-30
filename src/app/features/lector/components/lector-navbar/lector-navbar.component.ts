import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';

/** Barra de navegación única del portal del lector. */
@Component({
  selector: 'app-lector-navbar',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './lector-navbar.component.html',
  host: { class: 'contents', '(document:keydown)': 'onAtajo($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LectorNavbarComponent {
  readonly activa = input.required<'CREDENCIAL' | 'PRESTAMOS' | 'AUTOPRESTAMO'>();
  readonly prestamos = input<number | null>(null);
  readonly atajoActivo = input<boolean>(true);

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('buscador');

  protected readonly claseActiva = 'bg-indigo-50 font-semibold text-indigo-700 shadow-2xs';
  protected readonly claseInactiva =
    'text-slate-600 transition-all hover:bg-white/60 hover:text-slate-900';

  protected readonly nombreCompleto = computed(() => {
    const usuario = this.auth.currentUser();
    return usuario ? `${usuario.nombre} ${usuario.apellidos}`.trim() : 'Estudiante';
  });

  protected readonly iniciales = computed(() => {
    const usuario = this.auth.currentUser();
    return usuario
      ? `${usuario.nombre.charAt(0)}${usuario.apellidos.charAt(0)}`.toUpperCase()
      : 'AL';
  });

  protected readonly shortcutLabel = computed(() =>
    /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl+K',
  );

  protected onAtajo(event: KeyboardEvent): void {
    if (this.atajoActivo() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.campo()?.nativeElement.focus();
    }
  }

  protected buscar(termino: string): void {
    const q = termino.trim();
    void this.router.navigate(['/catalogo'], { queryParams: q ? { q } : {} });
  }

  protected cerrarSesion(): void {
    this.auth.logout();
  }
}
