import { Injectable, signal } from '@angular/core';
import type {
  DevolucionOfflinePayload,
  EstadoTransaccionOffline,
  PrestamoOfflinePayload,
  ResumenColaOffline,
  TransaccionOfflineItem,
} from '../models/offline-queue.model';

export const OFFLINE_DB_NAME = 'bibliotk_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'cola_transacciones';

type EstadoFinalTransaccion = Extract<EstadoTransaccionOffline, 'SINCRONIZADO' | 'CONFLICTO'>;

@Injectable({ providedIn: 'root' })
export class OfflineQueueDbService {
  public readonly itemsEncolados = signal<TransaccionOfflineItem[]>([]);
  public readonly totalPendientes = signal<number>(0);

  private readonly dbPromise: Promise<IDBDatabase | null>;

  constructor() {
    this.dbPromise = this.abrirBaseDatos();
    void this.refrescarEstadoLocal();
  }

  private abrirBaseDatos(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || typeof globalThis.indexedDB === 'undefined') {
        resolve(null);
        return;
      }

      let request: IDBOpenDBRequest;
      try {
        request = globalThis.indexedDB.open(OFFLINE_DB_NAME, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'idTransaccionLocal' });
          store.createIndex('idx_estado', 'estado', { unique: false });
          store.createIndex('idx_tipo', 'tipoOperacion', { unique: false });
          store.createIndex('idx_timestamp', 'timestampEventoLocal', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }

  public async encolarPrestamo(payload: PrestamoOfflinePayload): Promise<TransaccionOfflineItem> {
    const item: TransaccionOfflineItem = {
      idTransaccionLocal: this.generarUuid(),
      tipoOperacion: 'PRESTAMO',
      timestampEventoLocal: new Date().toISOString(),
      estado: 'PENDIENTE',
      intentosSincronizacion: 0,
      ultimoError: null,
      prestamoPayload: payload,
    };

    await this.guardarItem(item);
    await this.refrescarEstadoLocal();
    return item;
  }

  public async encolarDevolucion(
    payload: DevolucionOfflinePayload,
  ): Promise<TransaccionOfflineItem> {
    const item: TransaccionOfflineItem = {
      idTransaccionLocal: this.generarUuid(),
      tipoOperacion: 'DEVOLUCION',
      timestampEventoLocal: new Date().toISOString(),
      estado: 'PENDIENTE',
      intentosSincronizacion: 0,
      ultimoError: null,
      devolucionPayload: payload,
    };

    await this.guardarItem(item);
    await this.refrescarEstadoLocal();
    return item;
  }

  public async guardarItem(item: TransaccionOfflineItem): Promise<void> {
    const db = await this.requerirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  public async obtenerTodos(): Promise<TransaccionOfflineItem[]> {
    const db = await this.dbPromise;
    if (!db) {
      return [];
    }

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => {
        const items = (request.result as TransaccionOfflineItem[]).sort(
          (a, b) =>
            new Date(a.timestampEventoLocal).getTime() - new Date(b.timestampEventoLocal).getTime(),
        );
        resolve(items);
      };
      request.onerror = () => reject(request.error);
    });
  }

  public async actualizarEstado(
    id: string,
    estado: EstadoFinalTransaccion,
    error?: string | null,
  ): Promise<void> {
    const db = await this.requerirDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const itemRequest = store.get(id);

      itemRequest.onsuccess = () => {
        const item = itemRequest.result as TransaccionOfflineItem | undefined;
        if (item) {
          item.estado = estado;
          item.intentosSincronizacion += 1;
          item.ultimoError = error ?? null;
          store.put(item);
        }
      };
      itemRequest.onerror = () => reject(itemRequest.error);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    await this.refrescarEstadoLocal();
  }

  /** Conserva la transacción en PENDIENTE pero registra el intento fallido. */
  public async registrarIntentoFallido(id: string, error: string): Promise<void> {
    const db = await this.requerirDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const itemRequest = store.get(id);

      itemRequest.onsuccess = () => {
        const item = itemRequest.result as TransaccionOfflineItem | undefined;
        if (item) {
          item.intentosSincronizacion += 1;
          item.ultimoError = error;
          store.put(item);
        }
      };
      itemRequest.onerror = () => reject(itemRequest.error);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    await this.refrescarEstadoLocal();
  }

  /** Devuelve un conflicto al estado PENDIENTE para reintentarlo manualmente. */
  public async reactivarItem(id: string): Promise<void> {
    const db = await this.requerirDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const itemRequest = store.get(id);

      itemRequest.onsuccess = () => {
        const item = itemRequest.result as TransaccionOfflineItem | undefined;
        if (item) {
          item.estado = 'PENDIENTE';
          item.ultimoError = null;
          store.put(item);
        }
      };
      itemRequest.onerror = () => reject(itemRequest.error);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    await this.refrescarEstadoLocal();
  }

  /** Depuración proactiva de registros sincronizados (Riesgo #11). */
  public async purgarSincronizados(): Promise<number> {
    const todos = await this.obtenerTodos();
    const sincronizados = todos.filter((item) => item.estado === 'SINCRONIZADO');
    if (sincronizados.length === 0) {
      return 0;
    }

    const db = await this.requerirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const item of sincronizados) {
        store.delete(item.idTransaccionLocal);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    await this.refrescarEstadoLocal();
    return sincronizados.length;
  }

  public async eliminarItem(id: string): Promise<void> {
    const db = await this.requerirDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    await this.refrescarEstadoLocal();
  }

  public async refrescarEstadoLocal(): Promise<void> {
    try {
      const lista = await this.obtenerTodos();
      this.itemsEncolados.set(lista);
      this.totalPendientes.set(lista.filter((item) => item.estado === 'PENDIENTE').length);
    } catch {
      // Entorno sin IndexedDB (SSR o inicialización temprana): se conserva el estado vacío.
    }
  }

  public obtenerResumen(): ResumenColaOffline {
    const items = this.itemsEncolados();
    return {
      total: items.length,
      pendientes: items.filter((item) => item.estado === 'PENDIENTE').length,
      sincronizados: items.filter((item) => item.estado === 'SINCRONIZADO').length,
      conflictos: items.filter((item) => item.estado === 'CONFLICTO').length,
      prestamosPendientes: items.filter(
        (item) => item.estado === 'PENDIENTE' && item.tipoOperacion === 'PRESTAMO',
      ).length,
      devolucionesPendientes: items.filter(
        (item) => item.estado === 'PENDIENTE' && item.tipoOperacion === 'DEVOLUCION',
      ).length,
    };
  }

  private async requerirDb(): Promise<IDBDatabase> {
    const db = await this.dbPromise;
    if (!db) {
      throw new Error(
        'IndexedDB no está disponible en este entorno; no es posible almacenar transacciones offline.',
      );
    }
    return db;
  }

  private generarUuid(): string {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }

    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (caracter) => {
      const aleatorio = Math.floor(Math.random() * 16);
      const valor = caracter === 'x' ? aleatorio : (aleatorio & 0x3) | 0x8;
      return valor.toString(16);
    });
  }
}
