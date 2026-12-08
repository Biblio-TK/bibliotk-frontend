import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../core/auth/auth.service';
import { MfaStepUpService } from '../../core/auth/mfa-step-up.service';
import { esCancelacionMfa } from '../../core/services/api-error.util';
import { EjemplarPublicoDetalleDto } from '../../core/api/models/ejemplar-publico-detalle-dto';
import { UpdateCopyStatusDto } from '../../core/api/models/update-copy-status-dto';
import {
  BookCatalogService,
  BookExtendedItem,
  type CatalogAdquisicionParam,
  type CatalogSortOption,
} from '../../core/services/book-catalog.service';
import { ConnectivityObserverService } from '../../core/services/connectivity-observer.service';
import { OfflineQueueDbService } from '../../core/services/offline-queue-db.service';
import { ConnectivityBannerComponent } from '../../shared/components/connectivity-banner/connectivity-banner.component';
import { ThemeToggleComponent } from '../../shared/components/theme-toggle/theme-toggle.component';
import { BookCoverFallbackDirective } from '../../shared/directives/book-cover-fallback.directive';
import { ValidarAutoprestamoComponent } from '../autoprestamo/validar-autoprestamo.component';
import { BookIngestionPageComponent } from '../catalogacion/pages/book-ingestion-page/book-ingestion-page.component';
import { BookDetailPageComponent } from '../catalogo/pages/book-detail-page/book-detail-page.component';
import { MostradorPageComponent } from '../circulacion/pages/mostrador-page/mostrador-page.component';
import { SyncPanelComponent } from './components/sync-panel/sync-panel.component';
import { EjemplaresSedesComponent } from './components/ejemplares-sedes/ejemplares-sedes.component';
import { NotificacionesCirculacionComponent } from './components/notificaciones-circulacion/notificaciones-circulacion.component';
import { ConfiguracionTarifasComponent } from '../multas/configuracion-tarifas.component';
import { MfaSeguridadCardComponent } from '../auth/components/mfa-seguridad-card/mfa-seguridad-card.component';
import { PreguntaSeguridadCardComponent } from '../auth/components/pregunta-seguridad-card/pregunta-seguridad-card.component';
import { SesionesActivasComponent } from '../auth/components/sesiones-activas/sesiones-activas.component';
import { MultasPanelComponent } from '../multas/multas-panel.component';
import { PadronPageComponent } from '../usuarios/pages/padron-page/padron-page.component';

type DashboardSection =
  | 'INVENTARIO'
  | 'DETALLE_LIBRO'
  | 'MOSTRADOR'
  | 'VALIDAR_AUTOPRESTAMO'
  | 'ALTA_MATERIAL'
  | 'SEDES'
  | 'ALUMNOS'
  | 'MULTAS'
  | 'CONFIG'
  | 'BUFFER_LOCAL';

type EstadoEjemplar = NonNullable<UpdateCopyStatusDto['estado']>;

/** Las bajas y reparaciones requieren una justificación obligatoria. */
function requiresConditionObservation(control: AbstractControl): ValidationErrors | null {
  const estado = control.get('estado')?.value as EstadoEjemplar | undefined;
  const observacion = String(control.get('observacionesCondicion')?.value ?? '').trim();

  if ((estado === 'BAJA' || estado === 'EN_REPARACION') && observacion.length === 0) {
    return { observacionRequerida: true };
  }

  return null;
}

@Component({
  selector: 'app-bibliotecario-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    ReactiveFormsModule,
    ButtonModule,
    TableModule,
    TagModule,
    DialogModule,
    ToastModule,
    BookIngestionPageComponent,
    BookDetailPageComponent,
    MostradorPageComponent,
    PadronPageComponent,
    BookCoverFallbackDirective,
    MultasPanelComponent,
    ValidarAutoprestamoComponent,
    ConfiguracionTarifasComponent,
    MfaSeguridadCardComponent,
    PreguntaSeguridadCardComponent,
    SesionesActivasComponent,
    EjemplaresSedesComponent,
    NotificacionesCirculacionComponent,
    SyncPanelComponent,
    ConnectivityBannerComponent,
    ThemeToggleComponent,
  ],
  templateUrl: './bibliotecario-dashboard.component.html',
  styleUrl: './bibliotecario-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onGlobalKeydown($event)',
  },
})
export class BibliotecarioDashboardComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly catalogService = inject(BookCatalogService);
  protected readonly mfaStepUp = inject(MfaStepUpService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private readonly headerSearchInput = viewChild<ElementRef<HTMLInputElement>>('headerSearchInput');
  private readonly mobileSearchInput = viewChild<ElementRef<HTMLInputElement>>('mobileSearchInput');

  protected readonly menuMovilAbierto = signal<boolean>(false);
  protected readonly mostrarBuscadorMovil = signal<boolean>(false);
  protected readonly mostrarFiltrosInventario = signal<boolean>(false);

  constructor() {
    effect(() => {
      if ((this.mfaStepUp.solicitudNavegarConfiguracion?.() ?? 0) > 0) {
        this.activeSection.set('CONFIG');
        this.menuMovilAbierto.set(false);
      }
    });

    if (typeof window !== 'undefined') {
      const onResize = (): void => {
        if (window.innerWidth >= 768) {
          if (this.menuMovilAbierto()) {
            this.menuMovilAbierto.set(false);
          }
          if (this.mostrarBuscadorMovil()) {
            this.mostrarBuscadorMovil.set(false);
          }
        }
      };
      window.addEventListener('resize', onResize, { passive: true });
      this.destroyRef.onDestroy(() => window.removeEventListener('resize', onResize));
    }
  }

  ngOnInit(): void {
    void this.mfaStepUp.cargarEstadoMfa?.();
  }

  protected onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cerrarMenuMovil();
      if (this.mostrarBuscadorMovil()) {
        this.mostrarBuscadorMovil.set(false);
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.enfocarBuscador();
    }
  }

  private enfocarBuscador(): void {
    const esMovil = typeof window !== 'undefined' && window.innerWidth < 768;
    if (esMovil) {
      this.mostrarBuscadorMovil.set(true);
      setTimeout(() => {
        const input = this.mobileSearchInput()?.nativeElement;
        input?.focus();
        input?.select();
      }, 0);
      return;
    }

    const input = this.headerSearchInput()?.nativeElement;
    input?.focus();
    input?.select();
  }

  protected toggleBuscadorMovil(): void {
    const siguiente = !this.mostrarBuscadorMovil();
    this.mostrarBuscadorMovil.set(siguiente);
    if (siguiente) {
      setTimeout(() => {
        this.mobileSearchInput()?.nativeElement.focus();
      }, 0);
    }
  }

  protected toggleMenuMovil(): void {
    this.menuMovilAbierto.update((abierto) => !abierto);
  }

  protected cerrarMenuMovil(): void {
    if (this.menuMovilAbierto()) {
      this.menuMovilAbierto.set(false);
    }
  }

  protected seleccionarSeccion(seccion: DashboardSection): void {
    if (seccion === 'INVENTARIO') {
      this.selectedDetailBookId.set(null);
    }
    this.activeSection.set(seccion);
    this.menuMovilAbierto.set(false);
  }

  protected irAConfiguracionMfa(): void {
    this.seleccionarSeccion('CONFIG');
  }

  protected readonly user = this.authService.currentUser;
  protected readonly currentYear = new Date().getFullYear();
  protected readonly offlineDb = inject(OfflineQueueDbService);
  protected readonly connectivity = inject(ConnectivityObserverService);

  protected readonly estadoSistemaFooter = computed(() => {
    const status = this.connectivity.connectionStatus();
    if (status === 'OFFLINE') {
      return {
        texto: 'Sin conexión (Offline)',
        puntoClase: 'bg-rose-500 animate-pulse',
        contenedorClase: 'border-rose-500/40 bg-rose-950/30',
        textoClase: 'text-rose-200',
      };
    }
    if (status === 'DEGRADED') {
      return {
        texto: 'Conexión lenta',
        puntoClase: 'bg-amber-400 animate-pulse',
        contenedorClase: 'border-amber-500/40 bg-amber-950/30',
        textoClase: 'text-amber-200',
      };
    }
    return {
      texto: 'Sistema en línea',
      puntoClase: 'bg-emerald-400',
      contenedorClase: 'border-slate-700/60 bg-slate-800/60',
      textoClase: 'text-slate-200',
    };
  });

  protected claseBotonSidebar(activa: boolean): string {
    return activa
      ? 'bg-indigo-600 text-white font-semibold shadow-xs hover:bg-indigo-500'
      : 'text-slate-300 font-medium hover:bg-slate-800/80 hover:text-white';
  }

  // Métricas derivadas reales de los datos cargados desde la API
  protected readonly promedioEjemplaresPorTitulo = computed(() => {
    const { totalTitulos, ejemplaresFisicos } = this.catalogService.stats();
    if (totalTitulos <= 0) return '0.0';
    return (ejemplaresFisicos / totalTitulos).toFixed(1);
  });

  protected readonly porcentajeEnPrestamo = computed(() => {
    const { ejemplaresFisicos, prestamosActivos } = this.catalogService.stats();
    if (ejemplaresFisicos <= 0) return 0;
    return Math.min(100, Math.round((prestamosActivos / ejemplaresFisicos) * 100));
  });

  protected readonly ejemplaresDisponibles = computed(() => {
    const { ejemplaresFisicos, prestamosActivos, enRestauracion } = this.catalogService.stats();
    return Math.max(0, ejemplaresFisicos - prestamosActivos - enRestauracion);
  });

  // Paginación dinámica del inventario
  protected readonly inventoryFirstItem = computed(() => {
    const total = this.catalogService.totalItems();
    const visible = this.catalogService.paginatedBooks().length;
    if (total === 0 || visible === 0) return 0;
    return (this.catalogService.currentPage() - 1) * this.catalogService.pageSize() + 1;
  });

  protected readonly inventoryLastItem = computed(() => {
    const first = this.inventoryFirstItem();
    if (first === 0) return 0;
    return Math.min(
      first + this.catalogService.paginatedBooks().length - 1,
      this.catalogService.totalItems(),
    );
  });

  protected readonly inventoryPageNumbers = computed(() =>
    Array.from({ length: this.catalogService.totalPages() }, (_, index) => index + 1),
  );

  // Sección activa en el sidebar
  protected readonly activeSection = signal<DashboardSection>(
    (this.activatedRoute.snapshot.data['initialSection'] as DashboardSection | undefined) ??
      (this.activatedRoute.snapshot.queryParamMap.get('seccion') === 'alta'
        ? 'ALTA_MATERIAL'
        : this.activatedRoute.snapshot.queryParamMap.get('seccion') === 'mostrador'
          ? 'MOSTRADOR'
          : 'INVENTARIO'),
  );

  // Filtros de inventario
  protected readonly searchInput = signal<string>('');
  protected readonly selectedBooks = signal<BookExtendedItem[]>([]);
  protected readonly filtrosActivosCount = computed(() => {
    let total = 0;
    if (this.catalogService.selectedCategory()) total += 1;
    if (this.catalogService.selectedAvailability() || this.catalogService.onlyAvailable()) {
      total += 1;
    }
    if (this.catalogService.selectedAcquisition()) total += 1;
    if (this.catalogService.sortBy() !== 'relevance') total += 1;
    return total;
  });
  protected readonly hayFiltrosOBusqueda = computed(
    () =>
      this.filtrosActivosCount() > 0 ||
      this.searchInput().trim().length > 0 ||
      this.catalogService.searchTerm().trim().length > 0,
  );

  // Modales y detalle embebido
  protected readonly showStatusDialog = signal<boolean>(false);
  protected readonly showImportDialog = signal<boolean>(false);
  protected readonly targetBookForStatus = signal<BookExtendedItem | null>(null);
  protected readonly selectedDetailBookId = signal<string | null>(null);

  // Ejemplares físicos del título seleccionado en el modal de estados
  protected readonly bookCopies = signal<EjemplarPublicoDetalleDto[]>([]);
  protected readonly selectedCopyId = signal<string>('');
  protected readonly loadingCopies = signal<boolean>(false);

  // Formulario para Actualizar Estado de Ejemplar
  protected readonly updateStatusForm = new FormGroup(
    {
      estado: new FormControl<EstadoEjemplar>('DISPONIBLE', { nonNullable: true }),
      pasillo: new FormControl<string>('', { nonNullable: true }),
      estante: new FormControl<string>('', { nonNullable: true }),
      nivelRepisa: new FormControl<string>('', { nonNullable: true }),
      observacionesCondicion: new FormControl<string>('', { nonNullable: true }),
    },
    { validators: [requiresConditionObservation] },
  );

  protected onSearchInventory(): void {
    const termino = this.searchInput().trim();
    this.searchInput.set(termino);
    if (this.activeSection() !== 'INVENTARIO') {
      this.selectedDetailBookId.set(null);
      this.activeSection.set('INVENTARIO');
    }
    this.menuMovilAbierto.set(false);
    this.mostrarBuscadorMovil.set(false);
    this.catalogService.setSearch(termino);
  }

  protected limpiarBusqueda(): void {
    this.searchInput.set('');
    this.catalogService.setSearch('');
  }

  protected toggleFiltrosInventario(): void {
    this.mostrarFiltrosInventario.update((abierto) => !abierto);
  }

  protected limpiarFiltrosInventario(): void {
    this.searchInput.set('');
    this.catalogService.clearFilters();
  }

  protected onCategoriaChange(event: Event): void {
    const valor = (event.target as HTMLSelectElement).value;
    this.catalogService.setCategory(valor || null);
  }

  protected onEstadoChange(event: Event): void {
    const valor = (event.target as HTMLSelectElement).value;
    this.catalogService.setAvailability(valor || null);
  }

  protected onAdquisicionChange(event: Event): void {
    const valor = (event.target as HTMLSelectElement).value;
    const adquisicion: CatalogAdquisicionParam | null =
      valor === 'COMPRA' || valor === 'DONACION' || valor === 'OTRO' ? valor : null;
    this.catalogService.setAcquisition(adquisicion);
  }

  protected onOrdenChange(event: Event): void {
    const valor = (event.target as HTMLSelectElement).value;
    const orden: CatalogSortOption =
      valor === 'title' || valor === 'year' || valor === 'availability' ? valor : 'relevance';
    this.catalogService.setSortBy(orden);
  }

  protected openNewBookModal(): void {
    this.seleccionarSeccion('ALTA_MATERIAL');
  }

  protected openBookDetail(book: BookExtendedItem): void {
    this.selectedDetailBookId.set(book.id);
    this.activeSection.set('DETALLE_LIBRO');
    this.menuMovilAbierto.set(false);
  }

  protected closeBookDetail(): void {
    this.seleccionarSeccion('INVENTARIO');
  }

  protected async openStatusModal(book: BookExtendedItem): Promise<void> {
    this.targetBookForStatus.set(book);
    this.bookCopies.set([]);
    this.selectedCopyId.set('');
    this.loadingCopies.set(true);
    this.updateStatusForm.reset({
      estado: book.availableCopies > 0 ? 'DISPONIBLE' : 'PRESTADO',
      pasillo: book.ubicacionPasillo ?? '',
      estante: book.ubicacionEstante ?? '',
      nivelRepisa: book.ubicacionNivel ?? '',
      observacionesCondicion: '',
    });
    this.showStatusDialog.set(true);

    const copias = await this.catalogService.getBookCopies(book.id);
    this.bookCopies.set(copias);
    this.loadingCopies.set(false);

    if (copias.length === 1) {
      this.onCopySelected(copias[0].id);
    }
  }

  protected onCopySelected(copyId: string): void {
    this.selectedCopyId.set(copyId);
    const copia = this.bookCopies().find((item) => item.id === copyId);
    if (!copia) return;

    this.updateStatusForm.patchValue({
      estado: copia.estado,
      pasillo: copia.pasillo,
      estante: copia.estante,
      nivelRepisa: copia.nivelRepisa ?? '',
      observacionesCondicion: '',
    });
  }

  protected requiresObservations(): boolean {
    const estado = this.updateStatusForm.get('estado')?.value as EstadoEjemplar | undefined;
    return estado === 'BAJA' || estado === 'EN_REPARACION';
  }

  protected async submitStatusUpdate(): Promise<void> {
    if (this.updateStatusForm.invalid) {
      this.updateStatusForm.markAllAsTouched();
      this.messageService.add({
        severity: 'warn',
        summary: 'Datos incompletos',
        detail: this.updateStatusForm.hasError('observacionRequerida')
          ? 'Las bajas y reparaciones requieren una observación que justifique el cambio.'
          : 'Revisa los campos del formulario antes de guardar.',
      });
      return;
    }

    const copyId = this.selectedCopyId();
    if (!copyId) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Selección requerida',
        detail: 'Selecciona el ejemplar que deseas actualizar.',
      });
      return;
    }

    const val = this.updateStatusForm.getRawValue();
    const payload: UpdateCopyStatusDto = {
      estado: val.estado,
      pasillo: val.pasillo.trim() || undefined,
      estante: val.estante.trim() || undefined,
      nivelRepisa: val.nivelRepisa.trim() || null,
      observacionesCondicion: val.observacionesCondicion.trim() || null,
    };

    try {
      const success = await this.catalogService.updateCopy(copyId, payload);
      if (success) {
        this.messageService.add({
          severity: 'success',
          summary: 'Ejemplar Actualizado',
          detail: `El ejemplar fue actualizado a estado ${val.estado}.`,
        });
        this.showStatusDialog.set(false);
        await this.catalogService.loadFromApi();
      } else {
        this.messageService.add({
          severity: 'error',
          summary: 'Error al actualizar',
          detail: 'No se pudo guardar el cambio en el servidor. Revisa tu conexión.',
        });
      }
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.messageService.add({
        severity: 'error',
        summary: 'Error al actualizar',
        detail: 'No se pudo guardar el cambio en el servidor. Revisa tu conexión.',
      });
    }
  }

  protected exportInventoryReport(): void {
    const books = this.catalogService.books();
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      'ID,Titulo,Autor,ISBN,Editorial,Anio,Dewey,CopiasTotales,Disponibles,Prestadas\n' +
      books
        .map(
          (b) =>
            `"${b.id}","${b.titulo}","${b.autor}","${b.isbn ?? ''}","${b.editorial ?? ''}",${b.anioPublicacion ?? ''},"${b.dewey ?? ''}",${b.totalCopies},${b.availableCopies},${b.loanedCopies}`,
        )
        .join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `inventario-bibliotk-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    this.messageService.add({
      severity: 'info',
      summary: 'Reporte Exportado',
      detail: 'Se ha descargado el archivo CSV del inventario maestro.',
    });
  }

  protected onLogout(): void {
    this.authService.logout();
  }
}
