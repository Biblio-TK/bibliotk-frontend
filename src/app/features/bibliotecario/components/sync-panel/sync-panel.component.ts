import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type {
  DevolucionOfflinePayload,
  EstadoTransaccionOffline,
  TransaccionOfflineItem,
} from '../../../../core/models/offline-queue.model';
import { ConnectivityObserverService } from '../../../../core/services/connectivity-observer.service';
import { OfflineQueueDbService } from '../../../../core/services/offline-queue-db.service';
import { OfflineSyncService } from '../../../../core/services/offline-sync.service';

@Component({
  selector: 'app-sync-panel',
  standalone: true,
  imports: [],
  templateUrl: './sync-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SyncPanelComponent {
  protected readonly observer = inject(ConnectivityObserverService);
  protected readonly offlineDb = inject(OfflineQueueDbService);
  private readonly offlineSync = inject(OfflineSyncService);

  protected readonly items = this.offlineDb.itemsEncolados;
  protected readonly resumen = computed(() => this.offlineDb.obtenerResumen());
  protected readonly ultimoResultado = this.offlineSync.ultimoResultado;
  protected readonly mensajeAccion = signal<string | null>(null);

  protected readonly sincronizadosVisibles = computed(() => {
    const resultado = this.ultimoResultado();
    return resultado && resultado.exitosos > 0 ? resultado.exitosos : this.resumen().sincronizados;
  });

  protected readonly puedeSincronizar = computed(
    () => this.observer.isOnline() && !this.observer.isSyncing(),
  );

  protected async forzarSincronizacion(): Promise<void> {
    if (!this.puedeSincronizar()) {
      return;
    }

    this.mensajeAccion.set(null);
    const resultado = await this.offlineSync.sincronizarCola();

    if (resultado.totalProcesados === 0) {
      this.mensajeAccion.set('No hay transacciones pendientes por sincronizar.');
      return;
    }

    if (resultado.sesionExpirada) {
      this.mensajeAccion.set(
        `La sesión expiró: inicia sesión de nuevo para sincronizar. ${resultado.fallidos} transacción(es) siguen en la cola local.`,
      );
      return;
    }

    this.mensajeAccion.set(
      `Sincronización finalizada: ${resultado.exitosos} exitosa(s), ${resultado.conflictos} conflicto(s) y ${resultado.fallidos} fallida(s).`,
    );
  }

  protected async depurarSincronizados(): Promise<void> {
    const purgados = await this.offlineDb.purgarSincronizados();
    this.mensajeAccion.set(
      purgados === 0
        ? 'No hay registros sincronizados que requieran depuración.'
        : `Se depuraron ${purgados} registro(s) sincronizado(s) de IndexedDB.`,
    );
  }

  protected async reintentar(item: TransaccionOfflineItem): Promise<void> {
    await this.offlineDb.reactivarItem(item.idTransaccionLocal);
    if (!this.observer.isOnline()) {
      this.mensajeAccion.set(
        'La transacción volvió a PENDIENTE, pero no hay conexión para sincronizarla.',
      );
      return;
    }
    await this.forzarSincronizacion();
  }

  protected async descartar(item: TransaccionOfflineItem): Promise<void> {
    await this.offlineDb.eliminarItem(item.idTransaccionLocal);
    this.mensajeAccion.set('La transacción local fue descartada del buffer.');
  }

  protected idCorto(id: string): string {
    return id.slice(0, 8).toUpperCase();
  }

  protected fechaLegible(iso: string): string {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) {
      return iso;
    }
    return fecha.toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private referenciaDevolucion(payload: DevolucionOfflinePayload): string {
    const prestamoId = payload.prestamoId ?? payload.prestamoIdTransaccionLocal;
    if (prestamoId) {
      return `Préstamo ${this.idCorto(prestamoId)}`;
    }
    return payload.identificadorEjemplar
      ? `Ejemplar ${payload.identificadorEjemplar}`
      : 'Lector no identificado';
  }

  protected lectorYMaterial(item: TransaccionOfflineItem): string {
    const payload = item.prestamoPayload ?? item.devolucionPayload;
    if (!payload) {
      return 'Sin datos de contexto';
    }

    const lector =
      payload.nombreLector ??
      payload.matriculaLector ??
      (item.devolucionPayload
        ? this.referenciaDevolucion(item.devolucionPayload)
        : 'Lector no identificado');
    const material =
      payload.tituloEjemplar ?? payload.codigoInventario ?? 'Material no identificado';
    return `${lector} · ${material}`;
  }

  protected etiquetaEstado(estado: EstadoTransaccionOffline): string {
    switch (estado) {
      case 'PENDIENTE':
        return 'Pendiente';
      case 'SINCRONIZADO':
        return 'Sincronizado';
      case 'CONFLICTO':
        return 'Conflicto';
    }
  }

  protected claseEstado(estado: EstadoTransaccionOffline): string {
    const base = 'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ';
    switch (estado) {
      case 'PENDIENTE':
        return `${base}bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70`;
      case 'SINCRONIZADO':
        return `${base}bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70`;
      case 'CONFLICTO':
        return `${base}bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70`;
    }
  }

  protected claseTipo(tipo: TransaccionOfflineItem['tipoOperacion']): string {
    const base = 'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ';
    return tipo === 'PRESTAMO'
      ? `${base}bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70`
      : `${base}bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70`;
  }
}
