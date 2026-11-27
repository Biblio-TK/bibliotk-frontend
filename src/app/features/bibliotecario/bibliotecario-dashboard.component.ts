import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../core/auth/auth.service';
import { BookCatalogService, BookExtendedItem } from '../../core/services/book-catalog.service';
import { BookCoverFallbackDirective } from '../../shared/directives/book-cover-fallback.directive';
import { BookIngestionPageComponent } from '../catalogacion/pages/book-ingestion-page/book-ingestion-page.component';
import { BookDetailPageComponent } from '../catalogo/pages/book-detail-page/book-detail-page.component';
import { MostradorPageComponent } from '../circulacion/pages/mostrador-page/mostrador-page.component';
import { PadronPageComponent } from '../usuarios/pages/padron-page/padron-page.component';

type DashboardSection =
  'INVENTARIO' | 'DETALLE_LIBRO' | 'MOSTRADOR' | 'ALTA_MATERIAL' | 'SEDES' | 'ALUMNOS' | 'CONFIG';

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
  ],
  templateUrl: './bibliotecario-dashboard.component.html',
  styleUrl: './bibliotecario-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BibliotecarioDashboardComponent {
  protected readonly authService = inject(AuthService);
  protected readonly catalogService = inject(BookCatalogService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);

  protected readonly user = this.authService.currentUser;
  protected readonly currentYear = new Date().getFullYear();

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
  protected readonly selectedDeweyFilter = signal<string>('TODOS');
  protected readonly selectedAvailabilityFilter = signal<string>('TODOS');
  protected readonly selectedLocationFilter = signal<string>('TODOS');
  protected readonly onlyPhysicalFilter = signal<boolean>(true);
  protected readonly selectedBooks = signal<BookExtendedItem[]>([]);

  // Modales y detalle embebido
  protected readonly showStatusDialog = signal<boolean>(false);
  protected readonly showImportDialog = signal<boolean>(false);
  protected readonly targetBookForStatus = signal<BookExtendedItem | null>(null);
  protected readonly selectedDetailBookId = signal<string | null>(null);

  // Formulario para Actualizar Estado de Ejemplar
  protected readonly updateStatusForm = new FormGroup({
    estado: new FormControl<
      'DISPONIBLE' | 'PRESTADO' | 'SOLO_SALA' | 'EN_REPARACION' | 'EXTRAVIADO' | 'BAJA'
    >('DISPONIBLE', { nonNullable: true }),
    pasillo: new FormControl<string>(''),
    estante: new FormControl<string>(''),
    observacionesCondicion: new FormControl<string>(''),
  });

  protected onSearchInventory(): void {
    this.catalogService.setSearch(this.searchInput());
  }

  protected openNewBookModal(): void {
    this.activeSection.set('ALTA_MATERIAL');
  }

  protected openBookDetail(book: BookExtendedItem): void {
    this.selectedDetailBookId.set(book.id);
    this.activeSection.set('DETALLE_LIBRO');
  }

  protected closeBookDetail(): void {
    this.selectedDetailBookId.set(null);
    this.activeSection.set('INVENTARIO');
  }

  protected openStatusModal(book: BookExtendedItem): void {
    this.targetBookForStatus.set(book);
    this.updateStatusForm.patchValue({
      estado: book.availableCopies > 0 ? 'DISPONIBLE' : 'PRESTADO',
      pasillo: book.ubicacionPasillo ?? 'Pasillo A',
      estante: book.ubicacionEstante ?? 'Estante A-01',
      observacionesCondicion: '',
    });
    this.showStatusDialog.set(true);
  }

  protected async submitStatusUpdate(): Promise<void> {
    const book = this.targetBookForStatus();
    if (!book) return;

    const val = this.updateStatusForm.getRawValue();
    // Actualizar de forma optimista
    this.catalogService.books.update((list) =>
      list.map((b) => {
        if (b.id === book.id) {
          const isAvail = val.estado === 'DISPONIBLE';
          return {
            ...b,
            availableCopies: isAvail ? Math.max(1, b.availableCopies) : 0,
            loanedCopies: val.estado === 'PRESTADO' ? Math.max(1, b.loanedCopies) : 0,
            estadoEtiqueta: isAvail
              ? 'DISPONIBLE'
              : val.estado === 'PRESTADO'
                ? 'EN_PRESTAMO'
                : 'RESTRINGIDO',
            ubicacionPasillo: val.pasillo || b.ubicacionPasillo,
            ubicacionEstante: val.estante || b.ubicacionEstante,
          };
        }
        return b;
      }),
    );

    this.messageService.add({
      severity: 'success',
      summary: 'Estado Actualizado',
      detail: `El ejemplar "${book.titulo}" fue actualizado a estado ${val.estado}.`,
    });
    this.showStatusDialog.set(false);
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
