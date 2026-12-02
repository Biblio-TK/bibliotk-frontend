import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { Api } from '../api/api';
import { registrarDevolucionPorId } from '../api/fn/prestamos/registrar-devolucion-por-id';
import { registrarPrestamo } from '../api/fn/prestamos/registrar-prestamo';
import type { TransaccionOfflineItem } from '../models/offline-queue.model';
import { ConnectivityObserverService } from './connectivity-observer.service';
import { OfflineQueueDbService } from './offline-queue-db.service';
import { OfflineSyncService } from './offline-sync.service';

function crearItem(
  id: string,
  tipo: TransaccionOfflineItem['tipoOperacion'],
  timestamp: string,
): TransaccionOfflineItem {
  return {
    idTransaccionLocal: id,
    tipoOperacion: tipo,
    timestampEventoLocal: timestamp,
    estado: 'PENDIENTE',
    intentosSincronizacion: 0,
    ultimoError: null,
    prestamoPayload:
      tipo === 'PRESTAMO' ? { identificadorUsuario: 'u1', identificadorEjemplar: 'e1' } : undefined,
    devolucionPayload:
      tipo === 'DEVOLUCION' ? { prestamoId: `prestamo-${id}`, devueltoConDanos: false } : undefined,
  };
}

describe('OfflineSyncService', () => {
  const invoke = vi.fn();
  const actualizarEstado = vi.fn();
  const registrarIntentoFallido = vi.fn();
  const purgarSincronizados = vi.fn();
  const refrescarEstadoLocal = vi.fn();
  const isOnline = signal(true);
  const isSyncing = signal(false);
  const onReconnected$ = new Subject<void>();

  let items: TransaccionOfflineItem[];

  beforeEach(() => {
    items = [
      crearItem('prestamo-1', 'PRESTAMO', '2026-11-30T08:00:00.000Z'),
      crearItem('devolucion-1', 'DEVOLUCION', '2026-11-30T10:00:00.000Z'),
    ];
    invoke.mockReset().mockResolvedValue({});
    actualizarEstado.mockReset().mockResolvedValue(undefined);
    registrarIntentoFallido.mockReset().mockResolvedValue(undefined);
    purgarSincronizados.mockReset().mockResolvedValue(1);
    refrescarEstadoLocal.mockReset().mockResolvedValue(undefined);
    isOnline.set(true);
    isSyncing.set(false);

    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        {
          provide: OfflineQueueDbService,
          useValue: {
            obtenerTodos: () => Promise.resolve(items),
            actualizarEstado,
            registrarIntentoFallido,
            purgarSincronizados,
            refrescarEstadoLocal,
          },
        },
        {
          provide: ConnectivityObserverService,
          useValue: { isOnline, isSyncing, onReconnected$ },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('sincroniza primero devoluciones y después préstamos FIFO', async () => {
    const service = TestBed.inject(OfflineSyncService);

    const resultado = await service.sincronizarCola();

    expect(invoke.mock.calls.map(([fn]) => fn)).toEqual([
      registrarDevolucionPorId,
      registrarPrestamo,
    ]);
    expect(invoke).toHaveBeenNthCalledWith(1, registrarDevolucionPorId, {
      id: 'prestamo-devolucion-1',
      body: expect.objectContaining({ devueltoConDanos: false }),
    });
    expect(invoke).toHaveBeenNthCalledWith(2, registrarPrestamo, {
      body: {
        identificadorUsuario: 'u1',
        identificadorEjemplar: 'e1',
        creadoOffline: true,
        idTransaccionLocal: 'prestamo-1',
      },
    });
    expect(actualizarEstado).toHaveBeenCalledWith('devolucion-1', 'SINCRONIZADO');
    expect(actualizarEstado).toHaveBeenCalledWith('prestamo-1', 'SINCRONIZADO');
    expect(purgarSincronizados).toHaveBeenCalledTimes(1);
    expect(resultado.exitosos).toBe(2);
    expect(service.ultimoResultado()?.exitosos).toBe(2);
    expect(isSyncing()).toBe(false);
  });

  it('marca CONFLICTO cuando el servidor responde 409 y no purga', async () => {
    invoke.mockRejectedValueOnce({ status: 409, message: 'Duplicado' });
    invoke.mockRejectedValueOnce({ status: 409, message: 'Duplicado' });
    const service = TestBed.inject(OfflineSyncService);

    const resultado = await service.sincronizarCola();

    expect(actualizarEstado).toHaveBeenCalledWith(
      'devolucion-1',
      'CONFLICTO',
      'El préstamo ya estaba devuelto.',
    );
    expect(resultado.conflictos).toBe(2);
    expect(purgarSincronizados).not.toHaveBeenCalled();
  });

  it('no sincroniza si el observer reporta OFFLINE', async () => {
    isOnline.set(false);
    const service = TestBed.inject(OfflineSyncService);

    const resultado = await service.sincronizarCola();

    expect(invoke).not.toHaveBeenCalled();
    expect(resultado.totalProcesados).toBe(0);
  });
});
