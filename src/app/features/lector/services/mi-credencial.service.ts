import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { obtenerMiCredencial } from '../../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../../core/api/models/mi-credencial-digital-response-dto';
import { AuthService } from '../../../core/auth/auth.service';
import { mensajeDeError } from '../../../core/services/api-error.util';

/**
 * Expediente de autogestión del lector.
 * Toda la información sale del backend; el identificador se toma del JWT.
 */
@Injectable({ providedIn: 'root' })
export class MiCredencialService {
  private readonly api = inject(Api);

  private readonly currentUser = inject(AuthService).currentUser;

  private solicitud = 0;
  private readonly datos = signal<{
    usuarioId: string | null;
    credencial: MiCredencialDigitalResponseDto;
  } | null>(null);

  /** Solo expone la credencial de la sesión vigente. */
  readonly credencial = computed(() => {
    const datos = this.datos();
    return datos && datos.usuarioId === this.usuarioId() ? datos.credencial : null;
  });
  readonly prestamos = computed(
    () => this.credencial()?.estadoCirculacion.ejemplaresEnPosesion ?? [],
  );
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    const usuarioId = this.usuarioId();
    this.loading.set(true);
    this.error.set(null);
    this.datos.set(null);

    try {
      const credencial = await this.api.invoke(obtenerMiCredencial);
      if (solicitud === this.solicitud) {
        this.datos.set({ usuarioId, credencial });
      }
    } catch (error: unknown) {
      if (solicitud === this.solicitud) {
        this.error.set(this.describeError(error));
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.loading.set(false);
      }
    }
  }

  private usuarioId(): string | null {
    return this.currentUser()?.id ?? null;
  }

  private describeError(error: unknown): string {
    return mensajeDeError(error, this.mensajePorEstado(error));
  }

  private mensajePorEstado(error: unknown): string {
    const status =
      typeof error === 'object' && error !== null
        ? (error as Record<string, unknown>)['status']
        : undefined;

    if (status === 401 || status === 403) {
      return 'Tu sesión no es válida o tu cuenta no tiene acceso a la credencial digital.';
    }
    if (status === 404) {
      return 'Aún no tienes una credencial digital emitida. Solicítala en biblioteca.';
    }
    if (status === 0) {
      return 'No fue posible conectar con el servidor. Verifica que el backend esté en ejecución.';
    }

    return 'No fue posible cargar tu credencial digital. Intenta nuevamente.';
  }
}
