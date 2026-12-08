import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { obtenerAdeudosPorUsuario } from '../../../core/api/fn/multas/obtener-adeudos-por-usuario';
import type { MultaDetalladaDto } from '../../../core/api/models/multa-detallada-dto';
import { AuthService } from '../../../core/auth/auth.service';

/** Multas del lector autenticado, agrupadas por préstamo. */
@Injectable({ providedIn: 'root' })
export class MisMultasService {
  private readonly api = inject(Api);
  private readonly currentUser = inject(AuthService).currentUser;

  private solicitud = 0;
  private readonly datos = signal<{ usuarioId: string; multas: MultaDetalladaDto[] } | null>(null);

  readonly error = signal<boolean>(false);

  /** `null` significa que aún no se conocen las multas, no que no existan. */
  readonly porPrestamo = computed<Map<string, MultaDetalladaDto[]> | null>(() => {
    const datos = this.datos();
    if (!datos || datos.usuarioId !== this.currentUser()?.id) {
      return null;
    }

    const mapa = new Map<string, MultaDetalladaDto[]>();
    for (const multa of datos.multas) {
      mapa.set(multa.prestamoId, [...(mapa.get(multa.prestamoId) ?? []), multa]);
    }
    return mapa;
  });

  async cargar(): Promise<void> {
    const usuarioId = this.currentUser()?.id;
    if (!usuarioId) {
      return;
    }

    const solicitud = ++this.solicitud;
    this.error.set(false);
    try {
      const { multas } = await this.api.invoke(obtenerAdeudosPorUsuario, { usuarioId });
      if (solicitud === this.solicitud) {
        this.datos.set({ usuarioId, multas });
      }
    } catch {
      if (solicitud === this.solicitud) {
        this.datos.set(null);
        this.error.set(true);
      }
    }
  }
}
