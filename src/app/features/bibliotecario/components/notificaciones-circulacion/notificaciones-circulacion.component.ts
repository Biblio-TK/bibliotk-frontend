import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { Api } from '../../../../core/api/api';
import { listarMultas } from '../../../../core/api/fn/multas/listar-multas';
import { obtenerKpisCirculacion } from '../../../../core/api/fn/prestamos/obtener-kpis-circulacion';
import { listarUsuarios } from '../../../../core/api/fn/usuarios/listar-usuarios';

export type SeccionNotificacion = 'MOSTRADOR' | 'ALUMNOS' | 'MULTAS';

export interface AlertaCirculacion {
  readonly id:
    'prestamos-vencidos' | 'prestamos-por-vencer' | 'solicitudes-registro' | 'multas-pendientes';
  readonly titulo: string;
  readonly descripcion: string;
  readonly cantidad: number;
  readonly seccion: SeccionNotificacion;
  readonly severidad: 'critica' | 'advertencia' | 'info';
  readonly icono: string;
  readonly etiquetaAccion: string;
}

function extraerEnteroNoNegativo(valor: unknown): number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? Math.floor(valor) : 0;
}

@Component({
  selector: 'app-notificaciones-circulacion',
  standalone: true,
  templateUrl: './notificaciones-circulacion.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative inline-block',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'cerrar()',
  },
})
export class NotificacionesCirculacionComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  readonly navegarASeccion = output<SeccionNotificacion>();

  protected readonly abierto = signal(false);
  protected readonly cargando = signal(false);
  protected readonly cargaInicialCompleta = signal(false);
  protected readonly errorCarga = signal<string | null>(null);

  private readonly vencidos = signal(0);
  private readonly porVencerHoy = signal(0);
  private readonly solicitudesPendientes = signal(0);
  private readonly multasPendientes = signal(0);

  protected readonly totalAlertas = computed(
    () =>
      this.vencidos() +
      this.porVencerHoy() +
      this.solicitudesPendientes() +
      this.multasPendientes(),
  );

  protected readonly badgeTexto = computed(() => {
    const total = this.totalAlertas();
    return total > 99 ? '99+' : String(total);
  });

  protected readonly etiquetaBoton = computed(() => {
    const total = this.totalAlertas();
    if (total <= 0) {
      return 'Notificaciones de circulación (sin alertas pendientes)';
    }
    return `Notificaciones de circulación (${total} alertas pendientes)`;
  });

  protected readonly alertas = computed<readonly AlertaCirculacion[]>(() => {
    const items: AlertaCirculacion[] = [];

    const totalVencidos = this.vencidos();
    if (totalVencidos > 0) {
      items.push({
        id: 'prestamos-vencidos',
        titulo: totalVencidos === 1 ? '1 préstamo vencido' : `${totalVencidos} préstamos vencidos`,
        descripcion: 'Requieren seguimiento o registro de devolución inmediata.',
        cantidad: totalVencidos,
        seccion: 'MOSTRADOR',
        severidad: 'critica',
        icono: 'pi-exclamation-triangle',
        etiquetaAccion: 'Ir a Mostrador',
      });
    }

    const totalPorVencer = this.porVencerHoy();
    if (totalPorVencer > 0) {
      items.push({
        id: 'prestamos-por-vencer',
        titulo:
          totalPorVencer === 1 ? '1 préstamo vence hoy' : `${totalPorVencer} préstamos vencen hoy`,
        descripcion: 'Material con fecha límite programada para el día de hoy.',
        cantidad: totalPorVencer,
        seccion: 'MOSTRADOR',
        severidad: 'advertencia',
        icono: 'pi-clock',
        etiquetaAccion: 'Ir a Mostrador',
      });
    }

    const totalSolicitudes = this.solicitudesPendientes();
    if (totalSolicitudes > 0) {
      items.push({
        id: 'solicitudes-registro',
        titulo:
          totalSolicitudes === 1
            ? '1 solicitud de registro pendiente'
            : `${totalSolicitudes} solicitudes de registro pendientes`,
        descripcion: 'Lectores en espera de validación de cuenta y credencial.',
        cantidad: totalSolicitudes,
        seccion: 'ALUMNOS',
        severidad: 'info',
        icono: 'pi-user-plus',
        etiquetaAccion: 'Revisar Padrón',
      });
    }

    const totalMultas = this.multasPendientes();
    if (totalMultas > 0) {
      items.push({
        id: 'multas-pendientes',
        titulo:
          totalMultas === 1
            ? '1 multa pendiente de cobro'
            : `${totalMultas} multas pendientes de cobro`,
        descripcion: 'Sanciones activas por retraso, daño o reposición por atender.',
        cantidad: totalMultas,
        seccion: 'MULTAS',
        severidad: 'advertencia',
        icono: 'pi-wallet',
        etiquetaAccion: 'Ir a Multas',
      });
    }

    return items;
  });

  ngOnInit(): void {
    void this.cargarAlertas();
  }

  protected toggle(): void {
    const proximoEstado = !this.abierto();
    this.abierto.set(proximoEstado);
    if (proximoEstado) {
      void this.cargarAlertas();
    }
  }

  protected cerrar(): void {
    this.abierto.set(false);
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.abierto()) {
      return;
    }
    const target = event.target;
    if (target instanceof Node && !this.elementRef.nativeElement.contains(target)) {
      this.cerrar();
    }
  }

  protected seleccionarAlerta(alerta: AlertaCirculacion): void {
    this.cerrar();
    this.navegarASeccion.emit(alerta.seccion);
  }

  async cargarAlertas(): Promise<void> {
    this.cargando.set(true);

    try {
      const [kpisRes, usuariosRes, multasRes] = await Promise.allSettled([
        this.api.invoke(obtenerKpisCirculacion),
        this.api.invoke(listarUsuarios, { page: 1, limit: 1, estado: 'PENDIENTE' }),
        this.api.invoke(listarMultas, { page: 1, limit: 1, estado: 'PENDIENTE' }),
      ]);

      let algunaResuelta = false;

      if (kpisRes.status === 'fulfilled') {
        algunaResuelta = true;
        this.vencidos.set(extraerEnteroNoNegativo(kpisRes.value?.vencidos));
        this.porVencerHoy.set(extraerEnteroNoNegativo(kpisRes.value?.porVencerHoy));
      }

      if (usuariosRes.status === 'fulfilled') {
        algunaResuelta = true;
        this.solicitudesPendientes.set(
          extraerEnteroNoNegativo(usuariosRes.value?.meta?.totalItems),
        );
      }

      if (multasRes.status === 'fulfilled') {
        algunaResuelta = true;
        this.multasPendientes.set(extraerEnteroNoNegativo(multasRes.value?.meta?.totalItems));
      }

      if (algunaResuelta) {
        this.errorCarga.set(null);
      } else {
        this.errorCarga.set('No fue posible actualizar las alertas de circulación.');
      }
    } finally {
      this.cargando.set(false);
      this.cargaInicialCompleta.set(true);
    }
  }
}
