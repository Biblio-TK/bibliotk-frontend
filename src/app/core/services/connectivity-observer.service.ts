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

  private readonly reconexionEvent$ = new Subject<void>();
  /**
   * Emite al confirmar la conexión con el servidor: la primera vez tras arrancar la app (para
   * enviar la cola que quedó de una sesión anterior) y cada vez que se pasa de OFFLINE a ONLINE.
   */
  public readonly onReconnected$ = this.reconexionEvent$.asObservable();
  private conexionConfirmada = false;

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
        void this.verificarSaludInmediata();
      });

    void this.verificarSaludInmediata();
  }

  public async verificarSaludInmediata(): Promise<boolean> {
    if (typeof window === 'undefined') {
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

      if (estadoAnterior === 'OFFLINE' || !this.conexionConfirmada) {
        this.conexionConfirmada = true;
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

  private marcarOffline(): void {
    this.isOnline.set(false);
    this.connectionStatus.set('OFFLINE');
    this.latencyMs.set(0);
    this.lastChecked.set(new Date());
  }
}
