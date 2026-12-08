import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { ToastModule } from 'primeng/toast';
import type { MultaDetalladaDto } from '../../core/api/models/multa-detallada-dto';
import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';
import { AuthService } from '../../core/auth/auth.service';
import { PreguntaSeguridadCardComponent } from '../auth/components/pregunta-seguridad-card/pregunta-seguridad-card.component';
import { SesionesActivasComponent } from '../auth/components/sesiones-activas/sesiones-activas.component';
import { BookCoverFallbackDirective } from '../../shared/directives/book-cover-fallback.directive';
import { CarnetPdfService } from '../usuarios/services/carnet-pdf.service';
import { LectorNavbarComponent } from './components/lector-navbar/lector-navbar.component';
import { MiCredencialService } from './services/mi-credencial.service';
import { MisMultasService } from './services/mis-multas.service';
import { MisPrestamosService } from './services/mis-prestamos.service';

type PestanaPrestamos = 'ACTIVOS' | 'HISTORIAL';

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

const ESTATUS: Record<
  PrestamoDetalladoDto['estatusVigencia'],
  { texto: string; clase: string; borde: string }
> = {
  EN_TIEMPO: {
    texto: 'En tiempo',
    clase:
      'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    borde: 'border-slate-200 border-l-emerald-500 dark:border-slate-800 dark:border-l-emerald-500',
  },
  POR_VENCER: {
    texto: 'Por vencer',
    clase:
      'text-amber-800 bg-amber-50 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    borde: 'border-amber-200 border-l-amber-500 dark:border-amber-800/70 dark:border-l-amber-500',
  },
  VENCIDO: {
    texto: 'Vencido',
    clase:
      'text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
    borde: 'border-rose-200 border-l-rose-500 dark:border-rose-800/70 dark:border-l-rose-500',
  },
  DEVUELTO: {
    texto: 'Devuelto',
    clase:
      'text-slate-600 bg-slate-50 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    borde: 'border-slate-200 border-l-slate-400 dark:border-slate-800 dark:border-l-slate-500',
  },
};

const MOTIVO_MULTA: Record<MultaDetalladaDto['motivo'], string> = {
  RETRASO: 'Retraso',
  DANO_MATERIAL: 'Daño del material',
  PERDIDA_MATERIAL: 'Pérdida del material',
};

const ESTADO_MULTA: Record<MultaDetalladaDto['estado'], { texto: string; clase: string }> = {
  PENDIENTE: {
    texto: 'Pendiente',
    clase: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  },
  PAGADA_EFECTIVO: {
    texto: 'Pagada',
    clase: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  CONDONADA: {
    texto: 'Condonada',
    clase: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
};

function porcentaje(parte: number, total: number): number {
  return total > 0 ? Math.min(100, Math.round((parte / total) * 100)) : 0;
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-lector-dashboard',
  standalone: true,
  imports: [
    LectorNavbarComponent,
    RouterLink,
    DialogModule,
    ToastModule,
    BookCoverFallbackDirective,
    PreguntaSeguridadCardComponent,
    SesionesActivasComponent,
  ],
  templateUrl: './lector-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LectorDashboardComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly credencial = inject(MiCredencialService);
  private readonly carnetPdf = inject(CarnetPdfService);

  private readonly misMultas = inject(MisMultasService);
  private readonly misPrestamos = inject(MisPrestamosService);
  private readonly messageService = inject(MessageService);

  protected readonly user = this.authService.currentUser;
  protected readonly cargandoCredencial = this.credencial.loading;
  protected readonly panel = this.misPrestamos.panel;
  protected readonly loading = this.misPrestamos.loading;
  protected readonly error = this.misPrestamos.error;
  protected readonly renovandoId = this.misPrestamos.renovandoId;
  protected readonly multas = this.misMultas.porPrestamo;
  protected readonly multasError = this.misMultas.error;
  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly pestana = signal<PestanaPrestamos>('ACTIVOS');

  protected readonly credencialQr = computed(
    () => this.credencial.credencial()?.credencialQr ?? null,
  );
  protected readonly prestamosActivos = computed(() => this.panel()?.prestamosActivosCount ?? 0);
  protected readonly cupoMaximo = computed(
    () => this.user()?.limiteLibros ?? this.panel()?.cupoMaximo ?? 0,
  );
  protected readonly tieneAdeudo = computed(() => (this.panel()?.multasPendientesTotal ?? 0) > 0);
  protected readonly adeudo = computed(() => {
    const panel = this.panel();
    return panel ? this.moneda(panel.multasPendientesTotal) : '—';
  });
  protected readonly esHistorial = computed(() => this.pestana() === 'HISTORIAL');
  protected readonly filtro = signal<string>('');
  protected readonly qrVisible = signal<boolean>(false);

  protected readonly diasPrestamo = computed(() => this.user()?.diasPrestamo ?? 0);
  protected readonly espaciosLibres = computed(() =>
    Math.max(0, this.cupoMaximo() - this.prestamosActivos()),
  );
  protected readonly usoCupo = computed(() =>
    porcentaje(this.prestamosActivos(), this.cupoMaximo()),
  );
  protected readonly proximo = computed(
    () =>
      this.panel()
        ?.prestamosActivos.filter((prestamo) => prestamo.estatusVigencia === 'POR_VENCER')
        .sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite))[0] ?? null,
  );
  protected readonly usoPorVencer = computed(() =>
    porcentaje(this.panel()?.proximosAVencerCount ?? 0, this.prestamosActivos()),
  );
  protected readonly historial = computed(() =>
    [...(this.panel()?.historialLectura ?? [])].sort((a, b) =>
      (b.fechaDevolucionReal ?? '').localeCompare(a.fechaDevolucionReal ?? ''),
    ),
  );
  protected readonly puntualidad = computed(() =>
    porcentaje(
      this.historial().filter((prestamo) => prestamo.diasRetraso === 0).length,
      this.historial().length,
    ),
  );
  protected readonly renovaciones = computed(() =>
    (this.panel()?.prestamosActivos ?? [])
      .filter((prestamo) => this.motivoNoRenovable(prestamo) === null)
      .reduce((total, prestamo) => total + prestamo.renovacionesDisponibles, 0),
  );
  protected readonly maxRenovaciones = computed(() => {
    const panel = this.panel();
    const prestamo = panel?.prestamosActivos[0] ?? panel?.historialLectura[0];
    return prestamo ? prestamo.renovacionesUsadas + prestamo.renovacionesDisponibles : null;
  });
  protected readonly usoRenovaciones = computed(() =>
    porcentaje(this.renovaciones(), (this.maxRenovaciones() ?? 0) * this.prestamosActivos()),
  );
  protected readonly activosFiltrados = computed(() =>
    this.filtrar(this.panel()?.prestamosActivos ?? []).sort((a, b) =>
      a.fechaLimite.localeCompare(b.fechaLimite),
    ),
  );
  protected readonly historialFiltrado = computed(() => this.filtrar(this.historial()));
  protected readonly devoluciones = computed(() =>
    this.esHistorial() ? this.historialFiltrado() : this.historial().slice(0, 2),
  );

  ngOnInit(): void {
    void this.cargarPrestamos();
    void this.cargarCredencial();
  }

  protected async cargarPrestamos(): Promise<void> {
    await Promise.all([this.misPrestamos.cargar(), this.misMultas.cargar()]);
  }

  private async cargarCredencial(): Promise<void> {
    await this.credencial.cargar();

    const token = this.credencialQr()?.qrTokenHash;
    if (!token) {
      return;
    }

    try {
      this.qrDataUrl.set(await this.carnetPdf.generarQrDataUrl(token, 480));
    } catch {
      this.qrDataUrl.set(null);
    }
  }

  private filtrar(prestamos: PrestamoDetalladoDto[]): PrestamoDetalladoDto[] {
    const termino = normalizar(this.filtro());
    return termino
      ? prestamos.filter(({ ejemplar }) =>
          normalizar(
            `${ejemplar.titulo} ${ejemplar.autor} ${ejemplar.signaturaTopografica}`,
          ).includes(termino),
        )
      : [...prestamos];
  }

  protected onFiltro(event: Event): void {
    this.filtro.set((event.target as HTMLInputElement).value);
  }

  protected folio(prestamo: PrestamoDetalladoDto): string {
    return prestamo.id.slice(0, 8).toUpperCase();
  }

  protected motivoNoRenovable(prestamo: PrestamoDetalladoDto): string | null {
    return this.misPrestamos.motivoNoRenovable(prestamo);
  }

  protected async renovar(prestamo: PrestamoDetalladoDto): Promise<void> {
    if (this.renovandoId() || this.motivoNoRenovable(prestamo) !== null) {
      return;
    }

    try {
      await this.misPrestamos.renovar(prestamo.id);
      this.messageService.add({
        severity: 'success',
        summary: 'Préstamo renovado',
        detail: `Se extendió la fecha límite de «${prestamo.ejemplar.titulo}».`,
      });
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo renovar',
        detail: error instanceof Error ? error.message : 'Intenta nuevamente.',
      });
    }
  }

  protected formatearFecha(fechaIso: string | null): string {
    const fecha = new Date(fechaIso ?? Number.NaN);
    if (Number.isNaN(fecha.getTime())) {
      return 'Fecha no disponible';
    }

    return `${String(fecha.getDate()).padStart(2, '0')} ${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`;
  }

  protected diasRestantesTexto(prestamo: PrestamoDetalladoDto): string {
    if (prestamo.estatusVigencia === 'VENCIDO') {
      return `Vencido hace ${prestamo.diasRetraso} día(s)`;
    }
    if (prestamo.diasRestantes === 0) {
      return 'Vence hoy';
    }

    return `${prestamo.diasRestantes} día(s) restante(s)`;
  }

  protected textoEstatus(prestamo: PrestamoDetalladoDto): string {
    return ESTATUS[prestamo.estatusVigencia].texto;
  }

  protected claseEstatus(prestamo: PrestamoDetalladoDto): string {
    return ESTATUS[prestamo.estatusVigencia].clase;
  }

  protected claseBorde(prestamo: PrestamoDetalladoDto): string {
    return ESTATUS[prestamo.estatusVigencia].borde;
  }

  protected multasDe(prestamo: PrestamoDetalladoDto): MultaDetalladaDto[] {
    return this.multas()?.get(prestamo.id) ?? [];
  }

  protected motivoMulta(multa: MultaDetalladaDto): string {
    return MOTIVO_MULTA[multa.motivo];
  }

  protected estadoMulta(multa: MultaDetalladaDto): { texto: string; clase: string } {
    return ESTADO_MULTA[multa.estado];
  }

  protected moneda(monto: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(monto);
  }
}
