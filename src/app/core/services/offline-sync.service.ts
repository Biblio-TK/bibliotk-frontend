import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Api } from '../api/api';
import { sincronizarLoteOffline } from '../api/fn/sync-offline/sincronizar-lote-offline';
import type { SyncOperacionItemDto } from '../api/models/sync-operacion-item-dto';
import type { SyncOperacionPayloadDto } from '../api/models/sync-operacion-payload-dto';
import type { SyncOperacionResultadoDto } from '../api/models/sync-operacion-resultado-dto';
import { AuthService } from '../auth/auth.service';
import type { TransaccionOfflineItem } from '../models/offline-queue.model';
import { estadoHttpDeError, mensajeDeError } from './api-error.util';
import { ConnectivityObserverService } from './connectivity-observer.service';
import { OfflineQueueDbService } from './offline-queue-db.service';

export interface DetalleSincronizacion {
  id: string;
  tipo: string;
  exito: boolean;
  error?: string;
}

export interface ResultadoSincronizacionCola {
  totalProcesados: number;
  exitosos: number;
  fallidos: number;
  conflictos: number;
  detalles: DetalleSincronizacion[];
  /** `true` si el servidor respondió 401: la cola se conserva hasta iniciar sesión de nuevo. */
  sesionExpirada?: boolean;
}

const RESULTADO_VACIO: ResultadoSincronizacionCola = {
  totalProcesados: 0,
  exitosos: 0,
  fallidos: 0,
  conflictos: 0,
  detalles: [],
};

/** Límite de operaciones por lote que acepta `POST /sync/batch` (`SyncBatchDto`). */
export const MAX_OPERACIONES_POR_LOTE = 100;

const MENSAJE_SESION_EXPIRADA =
  'La sesión expiró: inicia sesión de nuevo para sincronizar. Las transacciones siguen en la cola local.';
const MENSAJE_SIN_RESULTADO =
  'El servidor no devolvió un resultado para esta transacción; se reintentará en la próxima sincronización.';
const MENSAJE_ERROR_GENERICO = 'Error de sincronización con el servidor central.';

/**
 * `DUPLICADO_OMITIDO` cubre dos casos en el backend: la transacción ya se había sincronizado o ya
 * se había registrado con conflicto. Solo el mensaje los distingue.
 */
const DUPLICADO_CON_CONFLICTO_REGEX = /conflicto previo/i;

/** Roles autorizados por `POST /sync/batch`. */
const ROLES_SINCRONIZACION = new Set(['ADMIN', 'BIBLIOTECARIO']);

/**
 * Envía la cola offline de IndexedDB a `POST /sync/batch` (SyncOfflineModule), que ordena las
 * operaciones cronológicamente y garantiza idempotencia por `idTransaccionLocal`.
 */
@Injectable({ providedIn: 'root' })
export class OfflineSyncService {
  private readonly api = inject(Api);
  private readonly offlineDb = inject(OfflineQueueDbService);
  private readonly observer = inject(ConnectivityObserverService);
  private readonly auth = inject(AuthService);

  public readonly ultimoResultado = signal<ResultadoSincronizacionCola | null>(null);

  constructor() {
    this.observer.onReconnected$.subscribe(() => {
      // Sin sesión de personal el lote respondería 401/403; la cola espera al siguiente inicio de sesión.
      if (this.esPersonal()) {
        void this.sincronizarCola();
      }
    });

    // Tras un 401 la cola queda PENDIENTE: al volver a iniciar sesión el personal se reenvía.
    let eraPersonal = this.esPersonal();
    effect(() => {
      const esPersonal = this.esPersonal();
      if (esPersonal && !eraPersonal) {
        untracked(() => void this.sincronizarCola());
      }
      eraPersonal = esPersonal;
    });
  }

  private esPersonal(): boolean {
    const rol = this.auth.currentUser()?.rol;
    return !!rol && ROLES_SINCRONIZACION.has(rol);
  }

  public async sincronizarCola(): Promise<ResultadoSincronizacionCola> {
    if (this.observer.isSyncing() || !this.observer.isOnline()) {
      return RESULTADO_VACIO;
    }

    const items = await this.offlineDb.obtenerTodos();
    // Los conflictos quedan registrados en el servidor; se reenvían solo si se reactivan a mano.
    const pendientes = items.filter((item) => item.estado === 'PENDIENTE');

    if (pendientes.length === 0) {
      return RESULTADO_VACIO;
    }

    this.observer.isSyncing.set(true);

    const prestamosLocales = new Set(
      items
        .filter((item) => item.tipoOperacion === 'PRESTAMO')
        .map((item) => item.idTransaccionLocal),
    );

    const resultado: ResultadoSincronizacionCola = {
      totalProcesados: pendientes.length,
      exitosos: 0,
      fallidos: 0,
      conflictos: 0,
      detalles: [],
    };

    try {
      for (let inicio = 0; inicio < pendientes.length; inicio += MAX_OPERACIONES_POR_LOTE) {
        const lote = pendientes.slice(inicio, inicio + MAX_OPERACIONES_POR_LOTE);
        const continuar = await this.enviarLote(lote, prestamosLocales, resultado);
        if (!continuar) {
          // El resto de la cola sigue PENDIENTE y se reintenta en la próxima sincronización.
          await this.registrarFallidos(
            pendientes.slice(inicio + MAX_OPERACIONES_POR_LOTE),
            resultado.sesionExpirada ? MENSAJE_SESION_EXPIRADA : MENSAJE_ERROR_GENERICO,
            resultado,
          );
          break;
        }
      }

      if (resultado.exitosos > 0) {
        await this.offlineDb.purgarSincronizados();
      }
    } finally {
      this.observer.isSyncing.set(false);
      await this.offlineDb.refrescarEstadoLocal();
      this.ultimoResultado.set(resultado);
    }

    return resultado;
  }

  /** Devuelve `false` si el lote completo falló y no conviene enviar los siguientes. */
  private async enviarLote(
    lote: TransaccionOfflineItem[],
    prestamosLocales: ReadonlySet<string>,
    resultado: ResultadoSincronizacionCola,
  ): Promise<boolean> {
    let resultados: SyncOperacionResultadoDto[];
    try {
      const respuesta = await this.api.invoke(sincronizarLoteOffline, {
        body: { operaciones: lote.map((item) => this.aOperacion(item, prestamosLocales)) },
      });
      resultados = respuesta.resultados;
    } catch (error: unknown) {
      const sesionExpirada = estadoHttpDeError(error) === 401;
      if (sesionExpirada) {
        resultado.sesionExpirada = true;
      }
      await this.registrarFallidos(
        lote,
        sesionExpirada ? MENSAJE_SESION_EXPIRADA : mensajeDeError(error, MENSAJE_ERROR_GENERICO),
        resultado,
      );
      return false;
    }

    const porId = new Map(resultados.map((r) => [r.idTransaccionLocal, r]));
    for (const item of lote) {
      await this.aplicarResultado(item, porId.get(item.idTransaccionLocal), resultado);
    }
    return true;
  }

  private async aplicarResultado(
    item: TransaccionOfflineItem,
    respuesta: SyncOperacionResultadoDto | undefined,
    resultado: ResultadoSincronizacionCola,
  ): Promise<void> {
    if (!respuesta) {
      await this.registrarFallidos([item], MENSAJE_SIN_RESULTADO, resultado);
      return;
    }

    const esConflicto =
      respuesta.estado === 'CONFLICTO' ||
      (respuesta.estado === 'DUPLICADO_OMITIDO' &&
        DUPLICADO_CON_CONFLICTO_REGEX.test(respuesta.mensaje));

    if (esConflicto) {
      await this.offlineDb.actualizarEstado(
        item.idTransaccionLocal,
        'CONFLICTO',
        respuesta.mensaje,
      );
      resultado.conflictos += 1;
      resultado.detalles.push({
        id: item.idTransaccionLocal,
        tipo: item.tipoOperacion,
        exito: false,
        error: respuesta.mensaje,
      });
      return;
    }

    await this.offlineDb.actualizarEstado(item.idTransaccionLocal, 'SINCRONIZADO');
    resultado.exitosos += 1;
    resultado.detalles.push({ id: item.idTransaccionLocal, tipo: item.tipoOperacion, exito: true });
  }

  /** Conserva las transacciones en PENDIENTE registrando el intento fallido. */
  private async registrarFallidos(
    items: TransaccionOfflineItem[],
    mensaje: string,
    resultado: ResultadoSincronizacionCola,
  ): Promise<void> {
    for (const item of items) {
      await this.offlineDb.registrarIntentoFallido(item.idTransaccionLocal, mensaje);
      resultado.fallidos += 1;
      resultado.detalles.push({
        id: item.idTransaccionLocal,
        tipo: item.tipoOperacion,
        exito: false,
        error: mensaje,
      });
    }
  }

  private aOperacion(
    item: TransaccionOfflineItem,
    prestamosLocales: ReadonlySet<string>,
  ): SyncOperacionItemDto {
    return {
      idTransaccionLocal: item.idTransaccionLocal,
      tipoOperacion: item.tipoOperacion,
      timestampEventoLocal: item.timestampEventoLocal,
      payload:
        item.tipoOperacion === 'PRESTAMO'
          ? this.payloadPrestamo(item)
          : this.payloadDevolucion(item, prestamosLocales),
    };
  }

  private payloadPrestamo(item: TransaccionOfflineItem): SyncOperacionPayloadDto {
    return {
      identificadorUsuario: item.prestamoPayload?.identificadorUsuario,
      identificadorEjemplar: item.prestamoPayload?.identificadorEjemplar,
    };
  }

  private payloadDevolucion(
    item: TransaccionOfflineItem,
    prestamosLocales: ReadonlySet<string>,
  ): SyncOperacionPayloadDto {
    const payload = item.devolucionPayload;
    if (!payload) {
      return {};
    }

    // Colas creadas antes de `prestamoIdTransaccionLocal` guardaban el id local en `prestamoId`.
    const prestamoIdEsLocal = !!payload.prestamoId && prestamosLocales.has(payload.prestamoId);
    const referencia: SyncOperacionPayloadDto = prestamoIdEsLocal
      ? { prestamoIdTransaccionLocal: payload.prestamoId }
      : payload.prestamoId
        ? { prestamoId: payload.prestamoId }
        : payload.prestamoIdTransaccionLocal
          ? { prestamoIdTransaccionLocal: payload.prestamoIdTransaccionLocal }
          : { identificadorEjemplar: payload.identificadorEjemplar };

    return this.sinIndefinidos({
      ...referencia,
      devueltoConDanos: payload.devueltoConDanos,
      estadoEjemplarDestino: payload.estadoEjemplarDestino,
      notasDevolucion: payload.notasDevolucion,
      montoMultaDano: payload.montoMultaDano,
    });
  }

  private sinIndefinidos(payload: SyncOperacionPayloadDto): SyncOperacionPayloadDto {
    return Object.fromEntries(
      Object.entries(payload).filter(([, valor]) => valor !== undefined),
    ) as SyncOperacionPayloadDto;
  }
}
