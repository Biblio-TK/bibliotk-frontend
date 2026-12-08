import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { ConnectivityObserverService } from './connectivity-observer.service';

function definirEstadoNavegador(enLinea: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    get: () => enLinea,
  });
}

describe('ConnectivityObserverService', () => {
  let service: ConnectivityObserverService;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    definirEstadoNavegador(true);
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    definirEstadoNavegador(true);
  });

  it('emite OFFLINE al recibir el evento offline del navegador', async () => {
    definirEstadoNavegador(false);
    service = TestBed.inject(ConnectivityObserverService);

    window.dispatchEvent(new Event('offline'));
    await Promise.resolve();

    expect(service.isOnline()).toBe(false);
    expect(service.connectionStatus()).toBe('OFFLINE');
    expect(service.latencyMs()).toBe(0);
  });

  it('emite onReconnected$ al regresar de OFFLINE a ONLINE', async () => {
    definirEstadoNavegador(false);
    fetchMock.mockRejectedValue(new TypeError('Sin red'));
    service = TestBed.inject(ConnectivityObserverService);

    const reconexiones: number[] = [];
    service.onReconnected$.subscribe(() => {
      reconexiones.push(Date.now());
    });

    expect(service.connectionStatus()).toBe('OFFLINE');

    definirEstadoNavegador(true);
    fetchMock.mockResolvedValue(new Response('ok', { status: 200 }));

    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(service.connectionStatus()).toBe('ONLINE');
    });

    expect(reconexiones).toHaveLength(1);
    expect(service.isOnline()).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      `${environment.apiUrl}/health`,
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('emite onReconnected$ una sola vez al confirmar la conexión al arrancar', async () => {
    fetchMock.mockResolvedValue(new Response('ok', { status: 200 }));
    service = TestBed.inject(ConnectivityObserverService);

    const confirmaciones: number[] = [];
    service.onReconnected$.subscribe(() => {
      confirmaciones.push(Date.now());
    });

    await vi.waitFor(() => {
      expect(confirmaciones).toHaveLength(1);
    });

    fetchMock.mockResolvedValue(new Response('ok', { status: 200 }));
    await service.verificarSaludInmediata();

    expect(confirmaciones).toHaveLength(1);
  });
});
