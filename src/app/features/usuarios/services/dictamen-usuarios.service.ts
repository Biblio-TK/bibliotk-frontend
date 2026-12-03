import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { dictaminarUsuario } from '../../../core/api/fn/usuarios/dictaminar-usuario';
import { listarUsuarios } from '../../../core/api/fn/usuarios/listar-usuarios';
import type { DictamenUsuarioResponseDto } from '../../../core/api/models/dictamen-usuario-response-dto';
import type { DictaminarUsuarioDto } from '../../../core/api/models/dictaminar-usuario-dto';
import type { UsuarioPublicoDto } from '../../../core/api/models/usuario-publico-dto';
import type { PaginatedUsuariosResponseDto } from '../../../core/api/models/paginated-usuarios-response-dto';
import { AuthService } from '../../../core/auth/auth.service';
import { mensajeDeError } from '../../../core/services/api-error.util';

export type AccionDictamen = 'APROBAR' | 'RECHAZAR' | 'SUSPENDER' | 'REACTIVAR';

export const MAX_MOTIVO = 1000;
export const SOLICITUDES_POR_PAGINA = 10;

const ESTADO_POR_ACCION: Record<AccionDictamen, DictaminarUsuarioDto['nuevoEstado']> = {
  APROBAR: 'ACTIVO',
  REACTIVAR: 'ACTIVO',
  RECHAZAR: 'RECHAZADO',
  SUSPENDER: 'SUSPENDIDO',
};

type EstadoCuenta = UsuarioPublicoDto['estado'];

/** Estado en el que debe seguir la cuenta para que el dictamen tenga sentido. */
const ESTADOS_PREVIOS: Record<AccionDictamen, EstadoCuenta[]> = {
  APROBAR: ['PENDIENTE'],
  RECHAZAR: ['PENDIENTE'],
  SUSPENDER: ['ACTIVO'],
  REACTIVAR: ['SUSPENDIDO', 'RECHAZADO'],
};

const ETIQUETA_ESTADO: Record<EstadoCuenta, string> = {
  PENDIENTE: 'Pendiente',
  ACTIVO: 'Activo',
  RECHAZADO: 'Rechazado',
  SUSPENDIDO: 'Suspendido',
  INACTIVO: 'Inactivo',
};

export function requiereMotivo(accion: AccionDictamen): boolean {
  return ESTADO_POR_ACCION[accion] !== 'ACTIVO';
}

/** Dictamen de cuentas (RF-02): aprobar, rechazar, suspender o reactivar. */
@Injectable({ providedIn: 'root' })
export class DictamenUsuariosService {
  private readonly api = inject(Api);
  private readonly currentUser = inject(AuthService).currentUser;

  readonly procesandoId = signal<string | null>(null);

  /** Devuelve `null` si ya hay un dictamen en curso. */
  async dictaminar(
    usuario: UsuarioPublicoDto,
    accion: AccionDictamen,
    motivo = '',
  ): Promise<DictamenUsuarioResponseDto | null> {
    // El backend toma al operador del token de sesión; aquí solo se evita enviar sin sesión.
    if (!this.currentUser()?.id) {
      throw new Error('Tu sesión no es válida. Vuelve a iniciar sesión.');
    }

    const motivoLimpio = motivo.trim();
    if (requiereMotivo(accion) && !motivoLimpio) {
      throw new Error('Escribe el motivo del rechazo o la suspensión.');
    }
    if (this.procesandoId()) {
      return null;
    }

    const body: DictaminarUsuarioDto = {
      nuevoEstado: ESTADO_POR_ACCION[accion],
      ...(requiereMotivo(accion) ? { motivoRechazoOSuspension: motivoLimpio } : {}),
    };

    this.procesandoId.set(usuario.id);
    try {
      await this.verificarEstadoActual(usuario, accion);
      return await this.api.invoke(dictaminarUsuario, { id: usuario.id, body });
    } catch (error: unknown) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(mensajeDeError(error, 'No fue posible registrar el dictamen.'), {
        cause: error,
      });
    } finally {
      this.procesandoId.set(null);
    }
  }

  /**
   * El backend acepta dictámenes repetidos y regenera el QR al aprobar de nuevo, así que
   * antes de enviar se confirma que nadie más cambió la cuenta.
   */
  private async verificarEstadoActual(
    usuario: UsuarioPublicoDto,
    accion: AccionDictamen,
  ): Promise<void> {
    let respuesta: PaginatedUsuariosResponseDto;
    try {
      respuesta = await this.api.invoke(listarUsuarios, {
        page: 1,
        limit: SOLICITUDES_POR_PAGINA,
        search: usuario.matriculaOIdentificador,
      });
    } catch (error: unknown) {
      throw new Error(mensajeDeError(error, 'No fue posible verificar la cuenta.'), {
        cause: error,
      });
    }

    const actual = respuesta.data.find((candidato) => candidato.id === usuario.id);
    if (!actual) {
      throw new Error('La cuenta ya no existe. Se actualizó la lista.');
    }
    if (!ESTADOS_PREVIOS[accion].includes(actual.estado)) {
      throw new Error(
        `La cuenta ya está ${ETIQUETA_ESTADO[actual.estado]}; otra persona la dictaminó. Se actualizó la lista.`,
      );
    }
  }

  listarSolicitudes(page: number, search = ''): Promise<PaginatedUsuariosResponseDto> {
    return this.api.invoke(listarUsuarios, {
      page,
      limit: SOLICITUDES_POR_PAGINA,
      estado: 'PENDIENTE',
      search: search.trim() || undefined,
    });
  }

  async contarPendientes(): Promise<number> {
    const respuesta = await this.api.invoke(listarUsuarios, {
      page: 1,
      limit: 1,
      estado: 'PENDIENTE',
    });
    return respuesta.meta.totalItems;
  }
}
