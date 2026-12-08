import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { TransaccionOfflineItem } from '../../../../core/models/offline-queue.model';
import { ConnectivityObserverService } from '../../../../core/services/connectivity-observer.service';
import { OfflineQueueDbService } from '../../../../core/services/offline-queue-db.service';
import {
  type ResultadoSincronizacionCola,
  OfflineSyncService,
} from '../../../../core/services/offline-sync.service';
import { SyncPanelComponent } from './sync-panel.component';

describe('SyncPanelComponent', () => {
  const items = signal<TransaccionOfflineItem[]>([]);
  const isOnline = signal(true);
  const connectionStatus = signal<'ONLINE' | 'OFFLINE' | 'DEGRADED'>('ONLINE');
  const latencyMs = signal(42);
  const isSyncing = signal(false);
  const ultimoResultado = signal<ResultadoSincronizacionCola | null>(null);

  const offlineDb = {
    itemsEncolados: items,
    totalPendientes: signal(0),
    obtenerResumen: () => {
      const lista = items();
      const pendientes = lista.filter((item) => item.estado === 'PENDIENTE');
      return {
        total: lista.length,
        pendientes: pendientes.length,
        sincronizados: lista.filter((item) => item.estado === 'SINCRONIZADO').length,
        conflictos: lista.filter((item) => item.estado === 'CONFLICTO').length,
        prestamosPendientes: pendientes.filter((item) => item.tipoOperacion === 'PRESTAMO').length,
        devolucionesPendientes: pendientes.filter((item) => item.tipoOperacion === 'DEVOLUCION')
          .length,
      };
    },
    purgarSincronizados: vi.fn(),
    reactivarItem: vi.fn(),
    eliminarItem: vi.fn(),
    refrescarEstadoLocal: vi.fn(),
  };

  const observer = {
    isOnline,
    connectionStatus,
    latencyMs,
    isSyncing,
    lastChecked: signal(new Date()),
    verificarSaludInmediata: vi.fn(),
  };

  const offlineSync = {
    ultimoResultado,
    sincronizarCola: vi.fn(),
  };

  function crearComponente(): ComponentFixture<SyncPanelComponent> {
    const fixture = TestBed.createComponent(SyncPanelComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    items.set([]);
    isOnline.set(true);
    connectionStatus.set('ONLINE');
    latencyMs.set(42);
    isSyncing.set(false);
    ultimoResultado.set(null);
    offlineDb.purgarSincronizados.mockReset().mockResolvedValue(0);
    offlineDb.reactivarItem.mockReset().mockResolvedValue(undefined);
    offlineDb.eliminarItem.mockReset().mockResolvedValue(undefined);
    offlineSync.sincronizarCola.mockReset().mockResolvedValue({
      totalProcesados: 0,
      exitosos: 0,
      fallidos: 0,
      conflictos: 0,
      detalles: [],
    });

    TestBed.configureTestingModule({
      providers: [
        { provide: OfflineQueueDbService, useValue: offlineDb },
        { provide: ConnectivityObserverService, useValue: observer },
        { provide: OfflineSyncService, useValue: offlineSync },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renderiza las 4 tarjetas KPI del panel', () => {
    const fixture = crearComponente();
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(texto).toContain('Estado de Conexión');
    expect(texto).toContain('Operaciones en Buffer');
    expect(texto).toContain('Sincronizados');
    expect(texto).toContain('Conflictos');
    expect(texto).toContain('42 ms');
  });

  it('no ofrece al usuario un botón para simular caídas de red', () => {
    const fixture = crearComponente();
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(texto).not.toContain('Simular Caída de Red');
    expect(texto).not.toContain('Restaurar Conexión');
  });

  it('ejecuta sincronizarCola() al hacer clic en Forzar Sincronización', async () => {
    const fixture = crearComponente();
    const botones = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    const forzar = botones.find((boton) => boton.textContent?.includes('Forzar Sincronización'));

    expect(forzar).toBeDefined();
    forzar?.click();
    await fixture.whenStable();

    expect(offlineSync.sincronizarCola).toHaveBeenCalledWith();
  });

  it('avisa que hay que iniciar sesión cuando la sincronización recibe 401', async () => {
    offlineSync.sincronizarCola.mockResolvedValueOnce({
      totalProcesados: 2,
      exitosos: 0,
      fallidos: 2,
      conflictos: 0,
      detalles: [],
      sesionExpirada: true,
    } satisfies ResultadoSincronizacionCola);
    const fixture = crearComponente();
    const forzar = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((boton) => boton.textContent?.includes('Forzar Sincronización'));

    forzar?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('La sesión expiró');
    expect(texto).toContain('2 transacción(es) siguen en la cola');
  });

  it('referencia la devolución por ejemplar cuando no hay préstamo asociado', () => {
    items.set([
      {
        idTransaccionLocal: '44444444-4444-4444-8444-444444444444',
        tipoOperacion: 'DEVOLUCION',
        timestampEventoLocal: '2026-11-30T11:00:00.000Z',
        estado: 'PENDIENTE',
        intentosSincronizacion: 0,
        ultimoError: null,
        devolucionPayload: { identificadorEjemplar: 'BTK-2026-0099', devueltoConDanos: false },
      },
    ]);
    const fixture = crearComponente();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Ejemplar BTK-2026-0099');
  });

  it('muestra las transacciones encoladas con su estado y permite descartarlas', async () => {
    items.set([
      {
        idTransaccionLocal: '11111111-1111-4111-8111-111111111111',
        tipoOperacion: 'PRESTAMO',
        timestampEventoLocal: '2026-11-30T12:00:00.000Z',
        estado: 'PENDIENTE',
        intentosSincronizacion: 0,
        prestamoPayload: {
          identificadorUsuario: '202614098',
          identificadorEjemplar: 'BTK-2026-CC001',
          nombreLector: 'María Fernanda González',
          tituloEjemplar: 'Clean Code',
        },
      },
    ]);

    const fixture = crearComponente();
    const elemento = fixture.nativeElement as HTMLElement;
    expect(elemento.textContent).toContain('María Fernanda González · Clean Code');
    expect(elemento.textContent).toContain('Pendiente');

    const descartar = Array.from(elemento.querySelectorAll('button')).find((boton) =>
      boton.textContent?.includes('Descartar'),
    );
    descartar?.click();
    await fixture.whenStable();

    expect(offlineDb.eliminarItem).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
  });
});
