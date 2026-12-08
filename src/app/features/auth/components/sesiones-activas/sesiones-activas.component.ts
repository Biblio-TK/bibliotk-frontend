import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { cerrarOtrasSesiones } from '../../../../core/api/fn/auth/cerrar-otras-sesiones';
import { cerrarSesion } from '../../../../core/api/fn/auth/cerrar-sesion';
import { listarSesiones } from '../../../../core/api/fn/auth/listar-sesiones';
import type { SesionActivaDto } from '../../../../core/api/models/sesion-activa-dto';
import { esCancelacionMfa, mensajeDeError } from '../../../../core/services/api-error.util';

export type ConfirmacionCierreSesion =
  { tipo: 'una'; sesion: SesionActivaDto } | { tipo: 'otras'; cantidad: number };

@Component({
  selector: 'app-sesiones-activas',
  standalone: true,
  templateUrl: './sesiones-activas.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SesionesActivasComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly mensajes = inject(MessageService, { optional: true });

  protected readonly sesiones = signal<SesionActivaDto[]>([]);
  protected readonly cargando = signal<boolean>(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly errorAccion = signal<string | null>(null);

  protected readonly cerrandoSesionId = signal<string | null>(null);
  protected readonly cerrandoOtras = signal<boolean>(false);
  protected readonly confirmacionPendiente = signal<ConfirmacionCierreSesion | null>(null);

  protected readonly sesionesOrdenadas = computed<SesionActivaDto[]>(() => {
    const lista = this.sesiones();
    return [...lista].sort((a, b) => Number(b.actual) - Number(a.actual));
  });

  protected readonly otrasSesionesCount = computed<number>(
    () => this.sesiones().filter((sesion) => !sesion.actual).length,
  );

  protected readonly procesando = computed<boolean>(
    () => this.cerrandoSesionId() !== null || this.cerrandoOtras(),
  );

  ngOnInit(): void {
    void this.cargarSesiones();
  }

  @HostListener('document:keydown.escape')
  protected alPresionarEscape(): void {
    if (this.confirmacionPendiente() && !this.procesando()) {
      this.cancelarConfirmacion();
    }
  }

  protected async cargarSesiones(silencioso = false): Promise<void> {
    if (!silencioso) {
      this.cargando.set(true);
    }
    this.errorCarga.set(null);

    try {
      const respuesta = await this.api.invoke(listarSesiones);
      this.sesiones.set(Array.isArray(respuesta) ? respuesta : []);
    } catch (error: unknown) {
      if (!silencioso) {
        this.sesiones.set([]);
        this.errorCarga.set(
          mensajeDeError(error, 'No fue posible consultar las sesiones activas de tu cuenta.'),
        );
      }
    } finally {
      if (!silencioso) {
        this.cargando.set(false);
      }
    }
  }

  protected solicitarCerrarSesion(sesion: SesionActivaDto): void {
    if (sesion.actual || this.procesando()) {
      return;
    }
    this.errorAccion.set(null);
    this.confirmacionPendiente.set({ tipo: 'una', sesion });
  }

  protected solicitarCerrarOtras(): void {
    const cantidad = this.otrasSesionesCount();
    if (cantidad === 0 || this.procesando()) {
      return;
    }
    this.errorAccion.set(null);
    this.confirmacionPendiente.set({ tipo: 'otras', cantidad });
  }

  protected cancelarConfirmacion(): void {
    this.confirmacionPendiente.set(null);
  }

  protected async confirmarCierre(): Promise<void> {
    const confirmacion = this.confirmacionPendiente();
    if (!confirmacion || this.procesando()) {
      return;
    }

    // Cerramos el diálogo propio antes de invocar para no encimar con el modal MFA step-up del personal.
    this.confirmacionPendiente.set(null);

    if (confirmacion.tipo === 'una') {
      await this.ejecutarCerrarSesion(confirmacion.sesion);
      return;
    }

    await this.ejecutarCerrarOtras();
  }

  protected nombreDispositivo(sesion: SesionActivaDto): string {
    const limpio = sesion.dispositivo?.trim();
    return limpio ? limpio : 'Dispositivo desconocido';
  }

  protected esDispositivoMovil(sesion: SesionActivaDto): boolean {
    const fuente = `${sesion.dispositivo ?? ''} ${sesion.userAgent ?? ''}`;
    return /android|iphone|ipad|ipod|mobile|m[óo]vil/i.test(fuente);
  }

  protected formatearIp(ip: string | null | undefined): string {
    const limpia = ip?.trim().replace(/^::ffff:/i, '');
    return limpia ? limpia : 'No disponible';
  }

  protected formatearFecha(fechaIso: string | null | undefined): string {
    if (!fechaIso) {
      return '—';
    }
    const fecha = new Date(fechaIso);
    return Number.isNaN(fecha.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(fecha);
  }

  private async ejecutarCerrarSesion(sesion: SesionActivaDto): Promise<void> {
    this.cerrandoSesionId.set(sesion.id);
    this.errorAccion.set(null);

    try {
      await this.api.invoke(cerrarSesion, { id: sesion.id });
      this.sesiones.update((actuales) => actuales.filter((item) => item.id !== sesion.id));
      this.mensajes?.add({
        severity: 'success',
        summary: 'Sesión cerrada',
        detail: `Se revocó el acceso en ${this.nombreDispositivo(sesion)}.`,
      });
      await this.cargarSesiones(true);
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      const detalle = mensajeDeError(error, 'No fue posible cerrar la sesión seleccionada.');
      this.errorAccion.set(detalle);
      this.mensajes?.add({
        severity: 'error',
        summary: 'Error al cerrar sesión',
        detail: detalle,
      });
    } finally {
      this.cerrandoSesionId.set(null);
    }
  }

  private async ejecutarCerrarOtras(): Promise<void> {
    this.cerrandoOtras.set(true);
    this.errorAccion.set(null);

    try {
      const respuesta = await this.api.invoke(cerrarOtrasSesiones, {});
      this.sesiones.update((actuales) => actuales.filter((item) => item.actual));
      const total = respuesta?.revocadas ?? 0;
      this.mensajes?.add({
        severity: 'success',
        summary: 'Sesiones cerradas',
        detail:
          total === 1
            ? 'Se cerró 1 sesión remota.'
            : `Se cerraron ${total} sesiones en otros dispositivos.`,
      });
      await this.cargarSesiones(true);
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      const detalle = mensajeDeError(error, 'No fue posible cerrar las demás sesiones.');
      this.errorAccion.set(detalle);
      this.mensajes?.add({
        severity: 'error',
        summary: 'Error al cerrar sesiones',
        detail: detalle,
      });
    } finally {
      this.cerrandoOtras.set(false);
    }
  }
}
