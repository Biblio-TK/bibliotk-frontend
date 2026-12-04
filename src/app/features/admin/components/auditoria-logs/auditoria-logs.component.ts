import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { Api } from '../../../../core/api/api';
import {
  consultarBitacoraAuditoria,
  type ConsultarBitacoraAuditoria$Params,
} from '../../../../core/api/fn/auditoria/consultar-bitacora-auditoria';
import { obtenerDetalleLogAuditoria } from '../../../../core/api/fn/auditoria/obtener-detalle-log-auditoria';
import type { LogAuditoriaDetalleDto } from '../../../../core/api/models/log-auditoria-detalle-dto';
import type { MetadatosPaginacionAuditoriaDto } from '../../../../core/api/models/metadatos-paginacion-auditoria-dto';
import { mensajeDeError } from '../../../../core/services/api-error.util';

export type NivelLogFiltro = '' | 'INFO' | 'WARNING' | 'CRITICO' | 'SEGURIDAD' | 'SYNC_OFFLINE';

const LIMITE_POR_PAGINA = 15;

const MODULOS_AUDITORIA = [
  'AUTH',
  'USUARIOS',
  'LIBROS',
  'INVENTARIO',
  'PRESTAMOS',
  'MULTAS',
  'CONFIGURACION',
  'SISTEMA',
] as const;

const NIVELES_AUDITORIA: readonly Exclude<NivelLogFiltro, ''>[] = [
  'INFO',
  'WARNING',
  'CRITICO',
  'SEGURIDAD',
  'SYNC_OFFLINE',
];

/**
 * Consola forense de bitácora de auditoría en `/admin` (RF-17 / Sec. 16.4).
 * Consume `GET /auditoria/logs` (paginado y filtrable) y `GET /auditoria/logs/{id}`
 * para inspeccionar cambios anteriores/nuevos, IP y User-Agent.
 */
@Component({
  selector: 'app-auditoria-logs',
  standalone: true,
  imports: [FormsModule, DialogModule],
  templateUrl: './auditoria-logs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditoriaLogsComponent implements OnInit {
  private readonly api = inject(Api);

  protected readonly modulosDisponibles = MODULOS_AUDITORIA;
  protected readonly nivelesDisponibles = NIVELES_AUDITORIA;

  // Datos y paginación
  protected readonly logs = signal<LogAuditoriaDetalleDto[]>([]);
  protected readonly meta = signal<MetadatosPaginacionAuditoriaDto>({
    page: 1,
    limit: LIMITE_POR_PAGINA,
    totalItems: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  protected readonly cargando = signal<boolean>(false);
  protected readonly error = signal<string | null>(null);

  // Filtros reactivos
  protected readonly filtroModulo = signal<string>('');
  protected readonly filtroNivel = signal<NivelLogFiltro>('');
  protected readonly filtroAccion = signal<string>('');
  protected readonly filtroUsuarioId = signal<string>('');
  protected readonly filtroFechaDesde = signal<string>('');
  protected readonly filtroFechaHasta = signal<string>('');

  // Modal de detalle forense
  protected readonly modalDetalleVisible = signal<boolean>(false);
  protected readonly cargandoDetalle = signal<boolean>(false);
  protected readonly errorDetalle = signal<string | null>(null);
  protected readonly detalleSeleccionado = signal<LogAuditoriaDetalleDto | null>(null);

  protected readonly paginasVisibles = computed(() => {
    const total = Math.max(1, this.meta().totalPages);
    const actual = this.meta().page;
    const inicio = Math.max(1, actual - 2);
    const fin = Math.min(total, inicio + 4);
    const paginas: number[] = [];
    for (let p = inicio; p <= fin; p++) {
      paginas.push(p);
    }
    return paginas;
  });

  protected readonly tieneFiltrosActivos = computed(() =>
    Boolean(
      this.filtroModulo() ||
      this.filtroNivel() ||
      this.filtroAccion().trim() ||
      this.filtroUsuarioId().trim() ||
      this.filtroFechaDesde() ||
      this.filtroFechaHasta(),
    ),
  );

  ngOnInit(): void {
    void this.cargarLogs(1);
  }

  async cargarLogs(page = this.meta().page): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);

    const params: ConsultarBitacoraAuditoria$Params = {
      page,
      limit: LIMITE_POR_PAGINA,
    };

    const modulo = this.filtroModulo().trim();
    const nivel = this.filtroNivel();
    const accion = this.filtroAccion().trim();
    const usuarioId = this.filtroUsuarioId().trim();
    const fechaDesde = this.filtroFechaDesde().trim();
    const fechaHasta = this.filtroFechaHasta().trim();

    if (modulo) params.modulo = modulo;
    if (nivel) params.nivel = nivel;
    if (accion) params.accion = accion;
    if (usuarioId) params.usuarioId = usuarioId;
    if (fechaDesde) params.fechaDesde = new Date(`${fechaDesde}T00:00:00.000Z`).toISOString();
    if (fechaHasta) params.fechaHasta = new Date(`${fechaHasta}T23:59:59.999Z`).toISOString();

    try {
      const response = await this.api.invoke(consultarBitacoraAuditoria, params);
      this.logs.set(response.items ?? []);
      this.meta.set(
        response.meta ?? {
          page,
          limit: LIMITE_POR_PAGINA,
          totalItems: response.items?.length ?? 0,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: page > 1,
        },
      );
    } catch (err: unknown) {
      this.error.set(
        mensajeDeError(err, 'No fue posible consultar la bitácora de auditoría del servidor.'),
      );
    } finally {
      this.cargando.set(false);
    }
  }

  protected aplicarFiltros(): void {
    void this.cargarLogs(1);
  }

  protected limpiarFiltros(): void {
    this.filtroModulo.set('');
    this.filtroNivel.set('');
    this.filtroAccion.set('');
    this.filtroUsuarioId.set('');
    this.filtroFechaDesde.set('');
    this.filtroFechaHasta.set('');
    void this.cargarLogs(1);
  }

  protected irAPagina(page: number): void {
    if (page < 1 || page > this.meta().totalPages || page === this.meta().page) return;
    void this.cargarLogs(page);
  }

  async abrirDetalle(log: LogAuditoriaDetalleDto): Promise<void> {
    this.modalDetalleVisible.set(true);
    this.detalleSeleccionado.set(log);
    this.cargandoDetalle.set(true);
    this.errorDetalle.set(null);

    try {
      const detalle = await this.api.invoke(obtenerDetalleLogAuditoria, { id: log.id });
      this.detalleSeleccionado.set(detalle);
    } catch (err: unknown) {
      this.errorDetalle.set(
        mensajeDeError(err, 'No fue posible obtener el detalle completo del registro.'),
      );
    } finally {
      this.cargandoDetalle.set(false);
    }
  }

  protected formatearFecha(iso: string): string {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return iso;
    return fecha.toLocaleString('es-MX', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }

  protected formatearJson(datos: Record<string, unknown> | null): string {
    if (!datos || Object.keys(datos).length === 0) {
      return '— Sin datos registrados —';
    }
    try {
      return JSON.stringify(datos, null, 2);
    } catch {
      return String(datos);
    }
  }

  protected clasesNivel(nivel: LogAuditoriaDetalleDto['nivel']): string {
    switch (nivel) {
      case 'CRITICO':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
      case 'SEGURIDAD':
        return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800';
      case 'WARNING':
        return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
      case 'SYNC_OFFLINE':
        return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800';
      case 'INFO':
      default:
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
    }
  }
}
