import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { Api } from '../api/api';
import { AuthService } from '../auth/auth.service';
import { sincronizarLoteOffline } from '../api/fn/sync-offline/sincronizar-lote-offline';
import type { SyncBatchDto } from '../api/models/sync-batch-dto';
import type { SyncBatchResponseDto } from '../api/models/sync-batch-response-dto';
import type { SyncOperacionResultadoDto } from '../api/models/sync-operacion-resultado-dto';
import type { TransaccionOfflineItem } from '../models/offline-queue.model';
import { ConnectivityObserverService } from './connectivity-observer.service';
import { OfflineQueueDbService } from './offline-queue-db.service';
import { OfflineSyncService } from './offline-sync.service';

function crearPrestamoItem(id: string, timestamp: string): TransaccionOfflineItem {
  return {
    idTransaccionLocal: id,
    tipoOperacion: 'PRESTAMO',
    timestampEventoLocal: timestamp,
    estado: 'PENDIENTE',
    intentosSincronizacion: 0,
    ultimoError: null,
    prestamoPayload: {
      identificadorUsuario: 'TOKEN-QR',
      identificadorEjemplar: 'BTK-2026-0001',
      nombreLector: 'Lector Offline',
    },
  };
}

function crearDevolucionItem(
  id: string,
  timestamp: string,
  referencia: Partial<NonNullable<TransaccionOfflineItem['devolucionPayload']>>,
): TransaccionOfflineItem {
  return {
    idTransaccionLocal: id,
    tipoOperacion: 'DEVOLUCION',
    timestampEventoLocal: timestamp,
    estado: 'PENDIENTE',
    intentosSincronizacion: 0,
    ultimoError: null,
    devolucionPayload: {
      devueltoConDanos: false,
      estadoEjemplarDestino: 'DISPONIBLE',
      tituloEjemplar: 'Design Patterns',
      ...referencia,
    },
  };
}

function resultado(
  item: TransaccionOfflineItem,
  estado: SyncOperacionResultadoDto['estado'],
  mensaje = 'ok',
): SyncOperacionResultadoDto {
  return {
    idTransaccionLocal: item.idTransaccionLocal,
    tipoOperacion: item.tipoOperacion,
    timestampEventoLocal: item.timestampEventoLocal,
    estado,
    mensaje,
    prestamoId: null,
    colaId: null,
  };
}

function respuestaLote(resultados: SyncOperacionResultadoDto[]): SyncBatchResponseDto {
  return {
    terminalOrigen: 'MOSTRADOR-PWA',
    fechaSincronizacion: '2026-12-08T12:00:00.000Z',
    resumen: {
      totalRecibidas: resultados.length,
      sincronizadas: resultados.filter((r) => r.estado === 'SINCRONIZADO').length,
      duplicadasOmitidas: resultados.filter((r) => r.estado === 'DUPLICADO_OMITIDO').length,
      conflictos: resultados.filter((r) => r.estado === 'CONFLICTO').length,
    },
    resultados,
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
  const currentUser = signal<{ rol: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR' } | null>({
    rol: 'BIBLIOTECARIO',
  });

  let items: TransaccionOfflineItem[];

  const prestamo = crearPrestamoItem(
    '11111111-1111-4111-8111-111111111111',
    '2026-11-30T08:00:00.000Z',
  );
  const devolucionEnLinea = crearDevolucionItem(
    '22222222-2222-4222-8222-222222222222',
    '2026-11-30T09:00:00.000Z',
    { prestamoId: '66666666-6666-4666-8666-666666666666' },
  );

  function lotesEnviados(): SyncBatchDto[] {
    return invoke.mock.calls
      .filter(([fn]) => fn === sincronizarLoteOffline)
      .map(([, params]) => (params as { body: SyncBatchDto }).body);
  }

  beforeEach(() => {
    items = [prestamo, devolucionEnLinea];
    invoke.mockReset().mockImplementation((_fn: unknown, params: { body: SyncBatchDto }) =>
      Promise.resolve(
        respuestaLote(
          params.body.operaciones.map((op) =>
            resultado(
              items.find((i) => i.idTransaccionLocal === op.idTransaccionLocal)!,
              'SINCRONIZADO',
            ),
          ),
        ),
      ),
    );
    actualizarEstado.mockReset().mockResolvedValue(undefined);
    registrarIntentoFallido.mockReset().mockResolvedValue(undefined);
    purgarSincronizados.mockReset().mockResolvedValue(1);
    refrescarEstadoLocal.mockReset().mockResolvedValue(undefined);
    isOnline.set(true);
    isSyncing.set(false);
    currentUser.set({ rol: 'BIBLIOTECARIO' });

    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser } },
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

  it('envía la cola pendiente en un solo POST /sync/batch con idTransaccionLocal', async () => {
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(lotesEnviados()).toEqual([
      {
        operaciones: [
          {
            idTransaccionLocal: prestamo.idTransaccionLocal,
            tipoOperacion: 'PRESTAMO',
            timestampEventoLocal: prestamo.timestampEventoLocal,
            payload: {
              identificadorUsuario: 'TOKEN-QR',
              identificadorEjemplar: 'BTK-2026-0001',
            },
          },
          {
            idTransaccionLocal: devolucionEnLinea.idTransaccionLocal,
            tipoOperacion: 'DEVOLUCION',
            timestampEventoLocal: devolucionEnLinea.timestampEventoLocal,
            payload: {
              prestamoId: '66666666-6666-4666-8666-666666666666',
              devueltoConDanos: false,
              estadoEjemplarDestino: 'DISPONIBLE',
            },
          },
        ],
      },
    ]);
    expect(actualizarEstado).toHaveBeenCalledWith(prestamo.idTransaccionLocal, 'SINCRONIZADO');
    expect(actualizarEstado).toHaveBeenCalledWith(
      devolucionEnLinea.idTransaccionLocal,
      'SINCRONIZADO',
    );
    expect(purgarSincronizados).toHaveBeenCalledTimes(1);
    expect(res.exitosos).toBe(2);
    expect(service.ultimoResultado()?.exitosos).toBe(2);
    expect(isSyncing()).toBe(false);
  });

  it('referencia por idTransaccionLocal la devolución de un préstamo creado offline', async () => {
    const devolucionDeOffline = crearDevolucionItem(
      '33333333-3333-4333-8333-333333333333',
      '2026-11-30T10:00:00.000Z',
      // Colas anteriores guardaban el id local del préstamo sintético en prestamoId.
      { prestamoId: prestamo.idTransaccionLocal },
    );
    const devolucionPorEjemplar = crearDevolucionItem(
      '44444444-4444-4444-8444-444444444444',
      '2026-11-30T11:00:00.000Z',
      { identificadorEjemplar: 'BTK-2026-0099' },
    );
    items = [prestamo, devolucionDeOffline, devolucionPorEjemplar];
    const service = TestBed.inject(OfflineSyncService);

    await service.sincronizarCola();

    const [lote] = lotesEnviados();
    expect(lote?.operaciones[1]?.payload).toEqual({
      prestamoIdTransaccionLocal: prestamo.idTransaccionLocal,
      devueltoConDanos: false,
      estadoEjemplarDestino: 'DISPONIBLE',
    });
    expect(lote?.operaciones[2]?.payload).toEqual({
      identificadorEjemplar: 'BTK-2026-0099',
      devueltoConDanos: false,
      estadoEjemplarDestino: 'DISPONIBLE',
    });
  });

  it('marca CONFLICTO con el mensaje del servidor y trata los duplicados como sincronizados', async () => {
    invoke.mockResolvedValueOnce(
      respuestaLote([
        resultado(prestamo, 'DUPLICADO_OMITIDO', 'La transacción ya había sido sincronizada.'),
        resultado(devolucionEnLinea, 'CONFLICTO', 'El préstamo ya estaba devuelto.'),
      ]),
    );
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(actualizarEstado).toHaveBeenCalledWith(prestamo.idTransaccionLocal, 'SINCRONIZADO');
    expect(actualizarEstado).toHaveBeenCalledWith(
      devolucionEnLinea.idTransaccionLocal,
      'CONFLICTO',
      'El préstamo ya estaba devuelto.',
    );
    expect(res.exitosos).toBe(1);
    expect(res.conflictos).toBe(1);
  });

  it('un duplicado de una transacción que ya tuvo conflicto sigue en CONFLICTO', async () => {
    const mensaje =
      'La transacción ya había sido registrada con conflicto previo: Ejemplar no disponible.';
    items = [prestamo];
    invoke.mockResolvedValueOnce(
      respuestaLote([resultado(prestamo, 'DUPLICADO_OMITIDO', mensaje)]),
    );
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(actualizarEstado).toHaveBeenCalledWith(
      prestamo.idTransaccionLocal,
      'CONFLICTO',
      mensaje,
    );
    expect(res.conflictos).toBe(1);
    expect(purgarSincronizados).not.toHaveBeenCalled();
  });

  it('un 401 conserva toda la cola en PENDIENTE y avisa que la sesión expiró', async () => {
    invoke.mockRejectedValueOnce({ status: 401, message: 'Unauthorized' });
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(actualizarEstado).not.toHaveBeenCalled();
    expect(purgarSincronizados).not.toHaveBeenCalled();
    expect(registrarIntentoFallido).toHaveBeenCalledTimes(2);
    expect(registrarIntentoFallido).toHaveBeenCalledWith(
      prestamo.idTransaccionLocal,
      expect.stringContaining('sesión'),
    );
    expect(res.sesionExpirada).toBe(true);
    expect(res.fallidos).toBe(2);
    expect(isSyncing()).toBe(false);
  });

  it('un corte de red durante el envío deja las transacciones pendientes', async () => {
    invoke.mockRejectedValueOnce({ status: 504, message: 'Gateway Timeout' });
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(actualizarEstado).not.toHaveBeenCalled();
    expect(registrarIntentoFallido).toHaveBeenCalledTimes(2);
    expect(res.fallidos).toBe(2);
    expect(res.sesionExpirada).toBeFalsy();
  });

  it('una operación sin resultado en la respuesta queda pendiente', async () => {
    invoke.mockResolvedValueOnce(respuestaLote([resultado(prestamo, 'SINCRONIZADO')]));
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(actualizarEstado).toHaveBeenCalledWith(prestamo.idTransaccionLocal, 'SINCRONIZADO');
    expect(registrarIntentoFallido).toHaveBeenCalledWith(
      devolucionEnLinea.idTransaccionLocal,
      expect.any(String),
    );
    expect(res.exitosos).toBe(1);
    expect(res.fallidos).toBe(1);
  });

  it('divide colas grandes en lotes de máximo 100 operaciones', async () => {
    items = Array.from({ length: 150 }, (_, i) =>
      crearPrestamoItem(
        `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        new Date(Date.UTC(2026, 10, 30, 8, 0, i)).toISOString(),
      ),
    );
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(lotesEnviados().map((lote) => lote.operaciones.length)).toEqual([100, 50]);
    expect(res.exitosos).toBe(150);
  });

  it('no reenvía automáticamente las transacciones en CONFLICTO', async () => {
    items = [{ ...prestamo, estado: 'CONFLICTO' }];
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(invoke).not.toHaveBeenCalled();
    expect(res.totalProcesados).toBe(0);
  });

  it('no sincroniza si el observer reporta OFFLINE', async () => {
    isOnline.set(false);
    const service = TestBed.inject(OfflineSyncService);

    const res = await service.sincronizarCola();

    expect(invoke).not.toHaveBeenCalled();
    expect(res.totalProcesados).toBe(0);
  });

  it('sincroniza sola al confirmar la conexión si hay sesión de personal', async () => {
    const service = TestBed.inject(OfflineSyncService);

    onReconnected$.next();

    await vi.waitFor(() => {
      expect(service.ultimoResultado()?.exitosos).toBe(2);
    });
  });

  it('no sincroniza automáticamente sin sesión de personal', async () => {
    currentUser.set({ rol: 'LECTOR' });
    TestBed.inject(OfflineSyncService);

    onReconnected$.next();
    currentUser.set(null);
    onReconnected$.next();
    await Promise.resolve();

    expect(invoke).not.toHaveBeenCalled();
  });

  it('envía la cola al volver a iniciar sesión el personal después de un 401', async () => {
    currentUser.set(null);
    const service = TestBed.inject(OfflineSyncService);
    TestBed.tick();
    expect(invoke).not.toHaveBeenCalled();

    currentUser.set({ rol: 'BIBLIOTECARIO' });
    TestBed.tick();

    await vi.waitFor(() => {
      expect(service.ultimoResultado()?.exitosos).toBe(2);
    });
  });

  it('no envía la cola al arrancar solo por tener sesión guardada', () => {
    TestBed.inject(OfflineSyncService);
    TestBed.tick();

    expect(invoke).not.toHaveBeenCalled();
  });
});
