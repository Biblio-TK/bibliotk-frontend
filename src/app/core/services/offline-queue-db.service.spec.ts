import 'fake-indexeddb/auto';
import type { TransaccionOfflineItem } from '../models/offline-queue.model';
import { OFFLINE_DB_NAME, OfflineQueueDbService } from './offline-queue-db.service';

const STORE_NAME = 'cola_transacciones';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function abrirBaseDeDatos(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(OFFLINE_DB_NAME, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function crearTransaccion(
  id: string,
  timestamp: string,
  tipo: TransaccionOfflineItem['tipoOperacion'],
): TransaccionOfflineItem {
  return {
    idTransaccionLocal: id,
    tipoOperacion: tipo,
    timestampEventoLocal: timestamp,
    estado: 'PENDIENTE',
    intentosSincronizacion: 0,
    ultimoError: null,
  };
}

describe('OfflineQueueDbService', () => {
  let service: OfflineQueueDbService;

  beforeEach(async () => {
    service = new OfflineQueueDbService();
    await service.refrescarEstadoLocal();
    const existentes = await service.obtenerTodos();
    for (const item of existentes) {
      await service.eliminarItem(item.idTransaccionLocal);
    }
  });

  it('inicializa la base bibliotk_offline_db con el object store y sus índices', async () => {
    const db = await abrirBaseDeDatos();

    expect(db.name).toBe(OFFLINE_DB_NAME);
    expect(db.objectStoreNames.contains(STORE_NAME)).toBe(true);

    const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
    expect(Array.from(store.indexNames)).toEqual(
      expect.arrayContaining(['idx_estado', 'idx_tipo', 'idx_timestamp']),
    );

    db.close();
    expect(await service.obtenerTodos()).toEqual([]);
  });

  it('encola préstamos y devoluciones con UUID v4 único y estado PENDIENTE', async () => {
    const prestamo = await service.encolarPrestamo({
      identificadorUsuario: '202614098',
      identificadorEjemplar: 'BTK-2026-CC001',
      nombreLector: 'María Fernanda González',
      tituloEjemplar: 'Clean Code',
    });
    const devolucion = await service.encolarDevolucion({
      prestamoId: 'prestamo-1',
      devueltoConDanos: false,
    });

    expect(prestamo.idTransaccionLocal).toMatch(UUID_V4);
    expect(devolucion.idTransaccionLocal).toMatch(UUID_V4);
    expect(prestamo.idTransaccionLocal).not.toBe(devolucion.idTransaccionLocal);
    expect(prestamo.estado).toBe('PENDIENTE');
    expect(devolucion.estado).toBe('PENDIENTE');
    expect(service.totalPendientes()).toBe(2);

    const resumen = service.obtenerResumen();
    expect(resumen.total).toBe(2);
    expect(resumen.pendientes).toBe(2);
    expect(resumen.prestamosPendientes).toBe(1);
    expect(resumen.devolucionesPendientes).toBe(1);
  });

  it('lista los items ordenados cronológicamente por timestampEventoLocal', async () => {
    await service.guardarItem(crearTransaccion('tx-luego', '2026-11-30T15:00:00.000Z', 'PRESTAMO'));
    await service.guardarItem(
      crearTransaccion('tx-antes', '2026-11-30T10:00:00.000Z', 'DEVOLUCION'),
    );
    await service.guardarItem(crearTransaccion('tx-medio', '2026-11-30T12:00:00.000Z', 'PRESTAMO'));

    const items = await service.obtenerTodos();

    expect(items.map((item) => item.idTransaccionLocal)).toEqual([
      'tx-antes',
      'tx-medio',
      'tx-luego',
    ]);
  });

  it('actualiza a SINCRONIZADO y purga los registros transmitidos', async () => {
    const sincronizada = await service.encolarPrestamo({
      identificadorUsuario: '202614098',
      identificadorEjemplar: 'BTK-2026-CC001',
    });
    const pendiente = await service.encolarDevolucion({
      prestamoId: 'prestamo-2',
      devueltoConDanos: true,
    });

    await service.actualizarEstado(sincronizada.idTransaccionLocal, 'SINCRONIZADO');

    const actualizada = (await service.obtenerTodos()).find(
      (item) => item.idTransaccionLocal === sincronizada.idTransaccionLocal,
    );
    expect(actualizada?.estado).toBe('SINCRONIZADO');
    expect(actualizada?.intentosSincronizacion).toBe(1);
    expect(service.obtenerResumen().sincronizados).toBe(1);

    const purgados = await service.purgarSincronizados();

    expect(purgados).toBe(1);
    expect((await service.obtenerTodos()).map((item) => item.idTransaccionLocal)).toEqual([
      pendiente.idTransaccionLocal,
    ]);
    expect(service.obtenerResumen().sincronizados).toBe(0);
  });

  it('mantiene un conflicto visible y lo reactiva a PENDIENTE', async () => {
    const item = await service.encolarPrestamo({
      identificadorUsuario: '202614098',
      identificadorEjemplar: 'BTK-2026-CC001',
    });

    await service.actualizarEstado(item.idTransaccionLocal, 'CONFLICTO', 'Duplicado');
    expect(service.obtenerResumen().conflictos).toBe(1);

    await service.reactivarItem(item.idTransaccionLocal);

    const reactivada = (await service.obtenerTodos())[0];
    expect(reactivada.estado).toBe('PENDIENTE');
    expect(reactivada.ultimoError).toBeNull();
    expect(service.obtenerResumen().conflictos).toBe(0);
  });
});
