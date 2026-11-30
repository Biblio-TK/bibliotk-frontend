import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../api/api';
import { registrarDevolucionPorId } from '../api/fn/prestamos/registrar-devolucion-por-id';
import { registrarPrestamo } from '../api/fn/prestamos/registrar-prestamo';
import type { TransaccionOfflineItem } from '../models/offline-queue.model';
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
}

const RESULTADO_VACIO: ResultadoSincronizacionCola = {
  totalProcesados: 0,
  exitosos: 0,
  fallidos: 0,
  conflictos: 0,
  detalles: [],
};

@Injectable({ providedIn: 'root' })
export class OfflineSyncService {
  private readonly api = inject(Api);
  private readonly offlineDb = inject(OfflineQueueDbService);
  private readonly observer = inject(ConnectivityObserverService);

  public readonly ultimoResultado = signal<ResultadoSincronizacionCola | null>(null);

  constructor() {
    this.observer.onReconnected$.subscribe(() => {
      void this.sincronizarCola();
    });
  }

  public async sincronizarCola(): Promise<ResultadoSincronizacionCola> {
    if (this.observer.isSyncing()) {
      return RESULTADO_VACIO;
    }

    if (!this.observer.isOnline()) {
      return RESULTADO_VACIO;
    }

    const items = await this.offlineDb.obtenerTodos();
    const pendientes = items.filter(
      (item) => item.estado === 'PENDIENTE' || item.estado === 'CONFLICTO',
    );

    if (pendientes.length === 0) {
      return RESULTADO_VACIO;
    }

    this.observer.isSyncing.set(true);

    // Prioridad estricta (Riesgo #3): primero devoluciones, luego préstamos FIFO.
    const devoluciones = pendientes.filter((item) => item.tipoOperacion === 'DEVOLUCION');
    const prestamos = pendientes.filter((item) => item.tipoOperacion === 'PRESTAMO');

    const resultado: ResultadoSincronizacionCola = {
      totalProcesados: pendientes.length,
      exitosos: 0,
      fallidos: 0,
      conflictos: 0,
      detalles: [],
    };

    try {
      for (const item of devoluciones) {
        await this.sincronizarDevolucion(item, resultado);
      }

      for (const item of prestamos) {
        await this.sincronizarPrestamo(item, resultado);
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

  private async sincronizarDevolucion(
    item: TransaccionOfflineItem,
    resultado: ResultadoSincronizacionCola,
  ): Promise<void> {
    const payload = item.devolucionPayload;
    if (!payload) {
      return;
    }

    try {
      await this.api.invoke(registrarDevolucionPorId, {
        id: payload.prestamoId,
        body: {
          devueltoConDanos: payload.devueltoConDanos,
          estadoEjemplarDestino: payload.estadoEjemplarDestino,
          notasDevolucion: payload.notasDevolucion,
          montoMultaDano: payload.montoMultaDano,
        },
      });
      await this.offlineDb.actualizarEstado(item.idTransaccionLocal, 'SINCRONIZADO');
      resultado.exitosos += 1;
      resultado.detalles.push({
        id: item.idTransaccionLocal,
        tipo: 'DEVOLUCION',
        exito: true,
      });
    } catch (error: unknown) {
      await this.registrarError(item, error, 'El préstamo ya estaba devuelto.', resultado);
    }
  }

  private async sincronizarPrestamo(
    item: TransaccionOfflineItem,
    resultado: ResultadoSincronizacionCola,
  ): Promise<void> {
    const payload = item.prestamoPayload;
    if (!payload) {
      return;
    }

    try {
      await this.api.invoke(registrarPrestamo, {
        body: {
          identificadorUsuario: payload.identificadorUsuario,
          identificadorEjemplar: payload.identificadorEjemplar,
          creadoOffline: true,
          idTransaccionLocal: item.idTransaccionLocal,
        },
      });
      await this.offlineDb.actualizarEstado(item.idTransaccionLocal, 'SINCRONIZADO');
      resultado.exitosos += 1;
      resultado.detalles.push({
        id: item.idTransaccionLocal,
        tipo: 'PRESTAMO',
        exito: true,
      });
    } catch (error: unknown) {
      await this.registrarError(
        item,
        error,
        'Transacción ya procesada o ejemplar duplicado.',
        resultado,
      );
    }
  }

  private async registrarError(
    item: TransaccionOfflineItem,
    error: unknown,
    mensajeConflicto: string,
    resultado: ResultadoSincronizacionCola,
  ): Promise<void> {
    const status = this.obtenerStatus(error);
    const mensaje = this.mensajeError(error);

    if (status === 409) {
      await this.offlineDb.actualizarEstado(item.idTransaccionLocal, 'CONFLICTO', mensajeConflicto);
      resultado.conflictos += 1;
    } else {
      await this.offlineDb.registrarIntentoFallido(item.idTransaccionLocal, mensaje);
      resultado.fallidos += 1;
    }

    resultado.detalles.push({
      id: item.idTransaccionLocal,
      tipo: item.tipoOperacion,
      exito: false,
      error: status === 409 ? mensajeConflicto : mensaje,
    });
  }

  private obtenerStatus(error: unknown): number | undefined {
    if (typeof error === 'object' && error !== null && 'status' in error) {
      const status = (error as { status?: unknown }).status;
      return typeof status === 'number' ? status : undefined;
    }
    return undefined;
  }

  private mensajeError(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'message' in error) {
      const mensaje = (error as { message?: unknown }).message;
      if (typeof mensaje === 'string' && mensaje.trim().length > 0) {
        return mensaje;
      }
    }
    return 'Error de sincronización con el servidor central.';
  }
}
