import { Injectable, OnDestroy, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

/** Tiempo sin actividad tras el que el kiosco cierra la sesión del lector. */
export const INACTIVIDAD_MS = 180_000;
export const RUTA_KIOSCO = '/lector/autoprestamo';

const EVENTOS_ACTIVIDAD = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;

/**
 * Cierra la sesión del lector tras un periodo sin actividad desde que usa el autopréstamo,
 * aunque después navegue a otras páginas del portal.
 */
@Injectable({ providedIn: 'root' })
export class SesionKioscoService implements OnDestroy {
  private readonly auth = inject(AuthService);
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private activo = false;
  private readonly alActividad = (): void => this.reiniciar();

  activar(): void {
    if (!this.activo) {
      this.activo = true;
      for (const evento of EVENTOS_ACTIVIDAD) {
        document.addEventListener(evento, this.alActividad, { passive: true });
      }
    }
    this.reiniciar();
  }

  /** Cierra la sesión y deja el kiosco en el inicio de sesión del autopréstamo. */
  cerrarSesion(): void {
    this.desactivar();
    this.auth.logout(RUTA_KIOSCO);
  }

  ngOnDestroy(): void {
    this.desactivar();
  }

  private reiniciar(): void {
    if (this.temporizador) {
      clearTimeout(this.temporizador);
    }
    this.temporizador = setTimeout(() => this.cerrarSesion(), INACTIVIDAD_MS);
  }

  private desactivar(): void {
    if (this.temporizador) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
    if (this.activo) {
      this.activo = false;
      for (const evento of EVENTOS_ACTIVIDAD) {
        document.removeEventListener(evento, this.alActividad);
      }
    }
  }
}
