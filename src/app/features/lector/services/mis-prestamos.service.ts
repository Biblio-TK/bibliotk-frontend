import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { obtenerMisPrestamos_1 as obtenerMisPrestamos } from '../../../core/api/fn/prestamos/obtener-mis-prestamos-1';
import { renovarPrestamo } from '../../../core/api/fn/prestamos/renovar-prestamo';
import type { PanelLectorPrestamosDto } from '../../../core/api/models/panel-lector-prestamos-dto';
import type { PrestamoDetalladoDto } from '../../../core/api/models/prestamo-detallado-dto';
import { AuthService } from '../../../core/auth/auth.service';
import { mensajeDeError } from '../../../core/services/api-error.util';

interface PanelDeUsuario {
  usuarioId: string | null;
  panel: PanelLectorPrestamosDto;
}

/** Préstamos activos, historial y renovaciones del lector autenticado (RF-10). */
@Injectable({ providedIn: 'root' })
export class MisPrestamosService {
  private readonly api = inject(Api);
  private readonly currentUser = inject(AuthService).currentUser;

  private solicitud = 0;
  private readonly datos = signal<PanelDeUsuario | null>(null);

  /** Solo expone datos de la sesión vigente, nunca los de una sesión anterior. */
  readonly panel = computed<PanelLectorPrestamosDto | null>(() => {
    const datos = this.datos();
    return datos && datos.usuarioId === this.usuarioId() ? datos.panel : null;
  });
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly renovandoId = signal<string | null>(null);

  async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    const usuarioId = this.usuarioId();
    this.loading.set(true);
    this.error.set(null);

    try {
      const panel = await this.api.invoke(obtenerMisPrestamos);
      if (solicitud === this.solicitud) {
        this.datos.set({ usuarioId, panel });
      }
    } catch (error: unknown) {
      if (solicitud === this.solicitud) {
        this.error.set(
          mensajeDeError(error, 'No fue posible cargar tus préstamos. Intenta nuevamente.'),
        );
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.loading.set(false);
      }
    }
  }

  async renovar(id: string): Promise<void> {
    if (this.renovandoId()) {
      return;
    }

    this.renovandoId.set(id);
    try {
      const renovado = await this.solicitarRenovacion(id);
      this.aplicarRenovacion(renovado);
      await this.cargar();
    } finally {
      this.renovandoId.set(null);
    }
  }

  motivoNoRenovable(prestamo: PrestamoDetalladoDto): string | null {
    if (prestamo.estatusVigencia === 'VENCIDO') {
      return 'Préstamo vencido: devuélvelo en mostrador.';
    }
    if ((this.panel()?.multasPendientesTotal ?? 0) > 0) {
      return 'Tienes adeudos pendientes.';
    }
    return prestamo.renovacionesDisponibles <= 0 ? 'Sin renovaciones disponibles.' : null;
  }

  private usuarioId(): string | null {
    return this.currentUser()?.id ?? null;
  }

  private async solicitarRenovacion(id: string): Promise<PrestamoDetalladoDto> {
    try {
      return await this.api.invoke(renovarPrestamo, { id });
    } catch (error: unknown) {
      throw new Error(
        mensajeDeError(error, 'No fue posible renovar el préstamo. Intenta nuevamente.'),
        { cause: error },
      );
    }
  }

  private aplicarRenovacion(renovado: PrestamoDetalladoDto): void {
    this.datos.update((datos) =>
      datos
        ? {
            ...datos,
            panel: {
              ...datos.panel,
              prestamosActivos: datos.panel.prestamosActivos.map((prestamo) =>
                prestamo.id === renovado.id ? renovado : prestamo,
              ),
            },
          }
        : datos,
    );
  }
}
