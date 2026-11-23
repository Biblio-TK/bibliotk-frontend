import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { obtenerMisPrestamos } from '../../../core/api/fn/circulacion/obtener-mis-prestamos';
import { obtenerMiCredencial } from '../../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../../core/api/models/mi-credencial-digital-response-dto';
import type { PrestamoResumenLectorDto } from '../../../core/api/models/prestamo-resumen-lector-dto';

/**
 * Expediente de autogestión del lector.
 * Toda la información sale del backend; el identificador se toma del JWT.
 */
@Injectable({ providedIn: 'root' })
export class MiCredencialService {
  private readonly api = inject(Api);

  readonly credencial = signal<MiCredencialDigitalResponseDto | null>(null);
  readonly prestamos = signal<PrestamoResumenLectorDto[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async cargar(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const [credencial, prestamos] = await Promise.all([
        this.api.invoke(obtenerMiCredencial),
        this.api.invoke(obtenerMisPrestamos),
      ]);

      this.credencial.set(credencial);
      this.prestamos.set(prestamos);
    } catch (error: unknown) {
      this.credencial.set(null);
      this.prestamos.set([]);
      this.error.set(this.describeError(error));
    } finally {
      this.loading.set(false);
    }
  }

  private describeError(error: unknown): string {
    if (typeof error === 'object' && error !== null) {
      const record = error as Record<string, unknown>;
      const body = record['error'];

      if (typeof body === 'object' && body !== null) {
        const message = (body as Record<string, unknown>)['message'];
        if (Array.isArray(message) && message.length > 0) {
          return message.map((item) => String(item)).join(' ');
        }
        if (typeof message === 'string' && message.trim().length > 0) {
          return message;
        }
      }

      const status = record['status'];
      if (status === 401 || status === 403) {
        return 'Tu sesión no es válida o tu cuenta no tiene acceso a la credencial digital.';
      }
      if (status === 404) {
        return 'Aún no tienes una credencial digital emitida. Solicítala en biblioteca.';
      }
      if (status === 0) {
        return 'No fue posible conectar con el servidor. Verifica que el backend esté en ejecución.';
      }
    }

    return 'No fue posible cargar tu credencial digital. Intenta nuevamente.';
  }
}
