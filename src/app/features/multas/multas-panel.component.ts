import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { BloquearCierreDialogoDirective } from '../../shared/directives/bloquear-cierre-dialogo.directive';
import { DictamenUsuariosService } from '../usuarios/services/dictamen-usuarios.service';
import { SolicitudesRegistroComponent } from './solicitudes-registro.component';
import type { MultaDetalladaDto } from '../../core/api/models/multa-detallada-dto';
import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';
import type { ResultadoSincronizacionRetrasosDto } from '../../core/api/models/resultado-sincronizacion-retrasos-dto';
import { esCancelacionMfa, mensajeDeError } from '../../core/services/api-error.util';
import {
  MENSAJE_MULTA_PREVIA,
  type EstadoHistorial,
  GestionMultasService,
  MIN_JUSTIFICACION,
  type MotivoMulta,
  POR_PAGINA,
  type VistaMultas,
} from './services/gestion-multas.service';

interface AccionMulta {
  tipo: 'COBRAR' | 'CONDONAR';
  multa: MultaDetalladaDto;
}
type MotivoSancion = 'DANO_MATERIAL' | 'PERDIDA_MATERIAL';

const MAX_JUSTIFICACION = 500;
const MAX_FOLIO = 50;

const CAUSAS: { valor: MotivoMulta | null; texto: string }[] = [
  { valor: null, texto: 'Todas las causas' },
  { valor: 'RETRASO', texto: 'Mora / Retraso' },
  { valor: 'DANO_MATERIAL', texto: 'Material Dañado' },
  { valor: 'PERDIDA_MATERIAL', texto: 'Extravío' },
];

const ESTADO_PRESTAMO: Record<
  MultaDetalladaDto['prestamo']['estado'],
  { texto: string; clase: string }
> = {
  ACTIVO: {
    texto: 'Activo',
    clase: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  },
  VENCIDO: {
    texto: 'Vencido',
    clase: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  },
  DEVUELTO: {
    texto: 'Devuelto',
    clase: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  PERDIDO: {
    texto: 'Perdido',
    clase: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  },
};

/** Panel administrativo de multas y adeudos (issue #24, Wireframe 15.B.4). */
@Component({
  selector: 'app-multas-panel',
  standalone: true,
  imports: [DialogModule, BloquearCierreDialogoDirective, SolicitudesRegistroComponent],
  templateUrl: './multas-panel.component.html',
  host: { '(document:keydown)': 'onTecla($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MultasPanelComponent implements OnInit {
  protected readonly multas = inject(GestionMultasService);
  private readonly mensajes = inject(MessageService);
  private readonly dictamen = inject(DictamenUsuariosService);

  protected readonly pestana = signal<'SOLICITUDES' | VistaMultas>('SOLICITUDES');
  protected readonly solicitudesPendientes = signal<number | null>(null);

  protected readonly causas = CAUSAS;
  protected readonly minJustificacion = MIN_JUSTIFICACION;
  protected readonly maxJustificacion = MAX_JUSTIFICACION;
  protected readonly maxFolio = MAX_FOLIO;
  protected readonly mensajeMultaPrevia = MENSAJE_MULTA_PREVIA;

  protected readonly accion = signal<AccionMulta | null>(null);
  protected readonly folio = signal<string>('');
  protected readonly justificacion = signal<string>('');
  protected readonly enviando = signal<boolean>(false);

  protected readonly menuManual = signal<boolean>(false);
  protected readonly sancionVisible = signal<boolean>(false);
  protected readonly terminoPrestamo = signal<string>('');
  protected readonly prestamos = signal<PrestamoDetalladoDto[] | null>(null);
  protected readonly buscandoPrestamos = signal<boolean>(false);
  protected readonly prestamoSeleccionado = signal<PrestamoDetalladoDto | null>(null);
  protected readonly multasPrevias = signal<MultaDetalladaDto[] | null>(null);
  protected readonly verificandoPrestamo = signal<boolean>(false);
  protected readonly motivoSancion = signal<MotivoSancion>('DANO_MATERIAL');
  protected readonly montoSancion = signal<string>('');
  protected readonly detallesSancion = signal<string>('');

  protected readonly sincronizarVisible = signal<boolean>(false);
  protected readonly resultadoSync = signal<ResultadoSincronizacionRetrasosDto | null>(null);

  protected readonly enSolicitudes = computed(() => this.pestana() === 'SOLICITUDES');
  protected readonly esPadron = computed(() => this.multas.vista() === 'PADRON');
  protected readonly visibles = this.multas.items;
  protected readonly desde = computed(() => {
    const meta = this.multas.meta();
    return meta && meta.totalItems > 0 ? (meta.page - 1) * POR_PAGINA + 1 : 0;
  });
  protected readonly hasta = computed(() => {
    const meta = this.multas.meta();
    return meta ? Math.min(meta.page * POR_PAGINA, meta.totalItems) : 0;
  });
  protected readonly paginas = computed(() =>
    Array.from({ length: this.multas.meta()?.totalPages ?? 0 }, (_, indice) => indice + 1),
  );
  protected readonly justificacionValida = computed(
    () => this.justificacion().trim().length >= MIN_JUSTIFICACION,
  );
  protected readonly montoNumerico = computed<number | null>(() => {
    const texto = this.montoSancion().trim();
    if (!texto) {
      return null;
    }
    return /^\d+(\.\d{1,2})?$/.test(texto) ? Number(texto) : Number.NaN;
  });
  protected readonly sancionValida = computed(() => {
    const monto = this.montoNumerico();
    if (!this.prestamoSeleccionado() || this.multasPrevias()?.length !== 0 || Number.isNaN(monto)) {
      return false;
    }
    if (monto !== null && monto < 0.01) {
      return false;
    }
    return this.motivoSancion() === 'PERDIDA_MATERIAL' || monto !== null;
  });

  ngOnInit(): void {
    void this.multas.cargar();
    void this.multas.cargarResumen();
    void this.contarSolicitudes();
  }

  protected async contarSolicitudes(): Promise<void> {
    try {
      this.solicitudesPendientes.set(await this.dictamen.contarPendientes());
    } catch {
      this.solicitudesPendientes.set(null);
    }
  }

  protected verSolicitudes(): void {
    this.pestana.set('SOLICITUDES');
  }

  protected onTecla(event: KeyboardEvent): void {
    if (event.key === 'F4') {
      event.preventDefault();
      this.menuManual.update((abierto) => !abierto);
    }
  }

  protected cambiarVista(vista: VistaMultas): void {
    this.pestana.set(vista);
    this.multas.vista.set(vista);
    this.multas.pagina.set(1);
    void this.multas.cargar();
  }

  protected cambiarCausa(motivo: MotivoMulta | null): void {
    this.multas.motivo.set(motivo);
    this.multas.pagina.set(1);
    void this.multas.cargar();
  }

  protected cambiarEstadoHistorial(estado: EstadoHistorial): void {
    this.multas.estadoHistorial.set(estado);
    this.multas.pagina.set(1);
    void this.multas.cargar();
  }

  protected buscar(termino: string): void {
    this.multas.busqueda.set(termino);
    this.multas.pagina.set(1);
    void this.multas.cargar();
  }

  protected irAPagina(pagina: number): void {
    const total = this.multas.meta()?.totalPages ?? 1;
    if (pagina < 1 || pagina > total) {
      return;
    }
    this.multas.pagina.set(pagina);
    void this.multas.cargar();
  }

  protected abrir(tipo: AccionMulta['tipo'], multa: MultaDetalladaDto): void {
    this.folio.set('');
    this.justificacion.set('');
    this.accion.set({ tipo, multa });
  }

  protected cerrarAccion(): void {
    this.accion.set(null);
  }

  protected async confirmarAccion(): Promise<void> {
    const accion = this.accion();
    if (!accion || this.enviando()) {
      return;
    }

    this.enviando.set(true);
    try {
      if (accion.tipo === 'COBRAR') {
        await this.multas.pagar(accion.multa.id, this.folio());
        this.avisar(
          'success',
          'Pago registrado',
          `Se registró el pago en efectivo de ${this.moneda(accion.multa.monto)}.`,
        );
      } else {
        await this.multas.condonar(accion.multa.id, this.justificacion());
        this.avisar(
          'success',
          'Multa condonada',
          'La multa quedó condonada y registrada en la bitácora.',
        );
      }
      this.accion.set(null);
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.avisar('error', 'No se pudo completar', this.textoError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  protected abrirSancion(): void {
    this.menuManual.set(false);
    this.terminoPrestamo.set('');
    this.prestamos.set(null);
    this.prestamoSeleccionado.set(null);
    this.multasPrevias.set(null);
    this.motivoSancion.set('DANO_MATERIAL');
    this.montoSancion.set('');
    this.detallesSancion.set('');
    this.sancionVisible.set(true);
  }

  protected async buscarPrestamos(): Promise<void> {
    this.buscandoPrestamos.set(true);
    try {
      this.prestamos.set(await this.multas.buscarPrestamos(this.terminoPrestamo()));
    } catch (error: unknown) {
      this.prestamos.set([]);
      this.avisar('error', 'No se pudo buscar', mensajeDeError(error, 'Intenta nuevamente.'));
    } finally {
      this.buscandoPrestamos.set(false);
    }
  }

  protected async seleccionarPrestamo(prestamo: PrestamoDetalladoDto): Promise<void> {
    this.prestamoSeleccionado.set(prestamo);
    this.multasPrevias.set(null);
    this.verificandoPrestamo.set(true);
    try {
      const previas = await this.multas.multasPreviasDevuelto(prestamo);
      if (this.prestamoSeleccionado()?.id === prestamo.id) {
        this.multasPrevias.set(previas);
      }
    } catch (error: unknown) {
      this.avisar('error', 'No se pudo verificar', mensajeDeError(error, 'Intenta nuevamente.'));
    } finally {
      this.verificandoPrestamo.set(false);
    }
  }

  protected async registrarSancion(): Promise<void> {
    const prestamo = this.prestamoSeleccionado();
    if (!prestamo || !this.sancionValida() || this.enviando()) {
      return;
    }

    const monto = this.montoNumerico();
    const detalles = this.detallesSancion().trim();
    this.enviando.set(true);
    try {
      await this.multas.sancionar(
        {
          prestamoId: prestamo.id,
          motivo: this.motivoSancion(),
          ...(monto !== null ? { monto } : {}),
          ...(detalles ? { detallesAdicionales: detalles } : {}),
        },
        prestamo,
      );
      this.sancionVisible.set(false);
      this.avisar(
        'success',
        'Sanción registrada',
        `Se registró la multa para «${prestamo.ejemplar.titulo}».`,
      );
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.avisar('error', 'No se pudo registrar', this.textoError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  protected abrirSincronizacion(): void {
    this.menuManual.set(false);
    this.resultadoSync.set(null);
    this.sincronizarVisible.set(true);
  }

  protected async sincronizar(): Promise<void> {
    if (this.enviando()) {
      return;
    }

    this.enviando.set(true);
    try {
      this.resultadoSync.set(await this.multas.sincronizarRetrasos());
    } catch (error: unknown) {
      this.avisar('error', 'No se pudo sincronizar', this.textoError(error));
    } finally {
      this.enviando.set(false);
    }
  }

  protected valorDe(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected iniciales(multa: MultaDetalladaDto): string {
    return `${multa.lector.nombre.charAt(0)}${multa.lector.apellidos.charAt(0)}`.toUpperCase();
  }

  protected causa(multa: MultaDetalladaDto): string {
    switch (multa.motivo) {
      case 'RETRASO':
        return `Retraso (${multa.diasRetraso} ${multa.diasRetraso === 1 ? 'día' : 'días'})`;
      case 'DANO_MATERIAL':
        return 'Material dañado';
      default:
        return 'Extravío de ejemplar';
    }
  }

  protected detalleCausa(multa: MultaDetalladaDto): string {
    return multa.motivo === 'RETRASO'
      ? `Vencimiento: ${this.fecha(multa.prestamo.fechaLimite)}`
      : `Registrada: ${this.fecha(multa.createdAt)}`;
  }

  protected estadoPrestamo(multa: MultaDetalladaDto): { texto: string; clase: string } {
    return ESTADO_PRESTAMO[multa.prestamo.estado];
  }

  protected moneda(monto: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(
      Number(monto),
    );
  }

  protected fecha(fechaIso: string | null): string {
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
        }).format(fecha);
  }

  protected plural(cantidad: number, singular: string, plural: string): string {
    return `${cantidad} ${cantidad === 1 ? singular : plural}`;
  }

  private textoError(error: unknown): string {
    return error instanceof Error ? error.message : 'Intenta nuevamente.';
  }

  private avisar(severity: 'success' | 'error', summary: string, detail: string): void {
    this.mensajes.add({ severity, summary, detail });
  }
}
