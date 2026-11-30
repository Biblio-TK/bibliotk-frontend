import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, fromEvent, interval, merge } from 'rxjs';
import { environment } from '../../../environments/environment';

export type EstadoConectividad = 'ONLINE' | 'OFFLINE' | 'DEGRADED';

const HEARTBEAT_MS = 20_000;
const HEALTH_TIMEOUT_MS = 5_000;
const LATENCIA_DEGRADADA_MS = 1_500;

@Injectable({ providedIn: 'root' })
export class ConnectivityObserverService {
  private readonly destroyRef = inject(DestroyRef);

  public readonly isOnline = signal<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  public readonly connectionStatus = signal<EstadoConectividad>(
    this.isOnline() ? 'ONLINE' : 'OFFLINE',
  );
  public readonly latencyMs = signal<number>(0);
  public readonly lastChecked = signal<Date>(new Date());
  public readonly isSyncing = signal<boolean>(false);
  public readonly simulatedOffline = signal<boolean>(false);

  private readonly reconexionEvent$ = new Subject<void>();
  public readonly onReconnected$ = this.reconexionEvent$.asObservable();

  constructor() {
    this.iniciarMonitoreo();
  }

  private get healthUrl(): string {
    return `${environment.apiUrl.replace(/\/+$/, '')}/health`;
  }

  private iniciarMonitoreo(): void {
    if (typeof window === 'undefined') {
      return;
    }

    merge(fromEvent(window, 'online'), fromEvent(window, 'offline'))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        void this.verificarSaludInmediata();
      });

    interval(HEARTBEAT_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (!this.simulatedOffline()) {
          void this.verificarSaludInmediata();
        }
      });

    void this.verificarSaludInmediata();
  }

  public async verificarSaludInmediata(): Promise<boolean> {
    if (typeof window === 'undefined') {
      return false;
    }

    if (this.simulatedOffline()) {
      this.marcarOffline();
      return false;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.marcarOffline();
      return false;
    }

    const controlador = new AbortController();
    const temporizador = globalThis.setTimeout(() => controlador.abort(), HEALTH_TIMEOUT_MS);
    const inicio = performance.now();

    try {
      const respuesta = await fetch(this.healthUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controlador.signal,
      });

      if (!respuesta.ok) {
        throw new Error(`Health check respondió ${respuesta.status}.`);
      }

      const latencia = Math.round(performance.now() - inicio);
      const estadoAnterior = this.connectionStatus();

      this.latencyMs.set(latencia);
      this.lastChecked.set(new Date());
      this.isOnline.set(true);
      this.connectionStatus.set(latencia > LATENCIA_DEGRADADA_MS ? 'DEGRADED' : 'ONLINE');

      if (estadoAnterior === 'OFFLINE') {
        this.reconexionEvent$.next();
      }

      return true;
    } catch {
      this.marcarOffline();
      return false;
    } finally {
      globalThis.clearTimeout(temporizador);
    }
  }

  /** Permite simular desconexión desde el panel para pruebas de contingencia. */
  public toggleSimularOffline(): void {
    const nuevo = !this.simulatedOffline();
    this.simulatedOffline.set(nuevo);

    if (nuevo) {
      this.marcarOffline();
      return;
    }

    void this.verificarSaludInmediata();
  }

  private marcarOffline(): void {
    this.isOnline.set(false);
    this.connectionStatus.set('OFFLINE');
    this.latencyMs.set(0);
    this.lastChecked.set(new Date());
  }
}
