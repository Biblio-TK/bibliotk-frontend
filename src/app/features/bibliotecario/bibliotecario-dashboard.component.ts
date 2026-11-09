import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../core/auth/auth.service';
import { BookCatalogService, BookExtendedItem } from '../../core/services/book-catalog.service';
import { BookIngestionPageComponent } from '../catalogacion/pages/book-ingestion-page/book-ingestion-page.component';
import { PadronPageComponent } from '../usuarios/pages/padron-page/padron-page.component';

type DashboardSection =
  'INVENTARIO' | 'MOSTRADOR' | 'ALTA_MATERIAL' | 'SEDES' | 'ALUMNOS' | 'CONFIG';

interface CirculationMovement {
  id: string;
  matricula: string;
  usuario: string;
  libro: string;
  tipo: 'ENTREGA' | 'DEVOLUCION';
  hora: string;
  estado: 'A_TIEMPO' | 'CON_RETRASO';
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
    PadronPageComponent,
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

  // Sección activa en el sidebar
  protected readonly activeSection = signal<DashboardSection>(
    (this.activatedRoute.snapshot.data['initialSection'] as DashboardSection | undefined) ??
      (this.activatedRoute.snapshot.queryParamMap.get('seccion') === 'alta'
        ? 'ALTA_MATERIAL'
        : 'INVENTARIO'),
  );

  // Filtros de inventario
  protected readonly searchInput = signal<string>('');
  protected readonly selectedDeweyFilter = signal<string>('TODOS');
  protected readonly selectedAvailabilityFilter = signal<string>('TODOS');
  protected readonly selectedLocationFilter = signal<string>('TODOS');
  protected readonly onlyPhysicalFilter = signal<boolean>(true);
  protected readonly selectedBooks = signal<BookExtendedItem[]>([]);

  // Modales
  protected readonly showStatusDialog = signal<boolean>(false);
  protected readonly showImportDialog = signal<boolean>(false);
  protected readonly targetBookForStatus = signal<BookExtendedItem | null>(null);

  // Formulario para Actualizar Estado de Ejemplar
  protected readonly updateStatusForm = new FormGroup({
    estadoDisponibilidad: new FormControl<
      'AVAILABLE' | 'LOANED' | 'MAINTENANCE' | 'LOST' | 'RETIRED'
    >('AVAILABLE', { nonNullable: true }),
    estadoFisico: new FormControl<'NEW' | 'GOOD' | 'FAIR' | 'DAMAGED'>('GOOD', {
      nonNullable: true,
    }),
    ubicacionPasillo: new FormControl<string>(''),
    ubicacionEstante: new FormControl<string>(''),
    notasAdministrativas: new FormControl<string>(''),
  });

  // Formulario Mostrador
  protected readonly circulationForm = new FormGroup({
    matricula: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    codigoEjemplar: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  protected readonly movements = signal<CirculationMovement[]>([]);

  protected onSearchInventory(): void {
    this.catalogService.setSearch(this.searchInput());
  }

  protected openNewBookModal(): void {
    this.activeSection.set('ALTA_MATERIAL');
  }

  protected openStatusModal(book: BookExtendedItem): void {
    this.targetBookForStatus.set(book);
    this.updateStatusForm.patchValue({
      estadoDisponibilidad: book.availableCopies > 0 ? 'AVAILABLE' : 'LOANED',
      estadoFisico: 'GOOD',
      ubicacionPasillo: book.ubicacionPasillo ?? 'Pasillo A',
      ubicacionEstante: book.ubicacionEstante ?? 'Estante A-01',
      notasAdministrativas: '',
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
          const isAvail = val.estadoDisponibilidad === 'AVAILABLE';
          return {
            ...b,
            availableCopies: isAvail ? Math.max(1, b.availableCopies) : 0,
            loanedCopies: !isAvail ? Math.max(1, b.loanedCopies) : 0,
            estadoEtiqueta: isAvail ? 'DISPONIBLE' : 'EN_PRESTAMO',
            ubicacionPasillo: val.ubicacionPasillo || b.ubicacionPasillo,
            ubicacionEstante: val.ubicacionEstante || b.ubicacionEstante,
          };
        }
        return b;
      }),
    );

    this.messageService.add({
      severity: 'success',
      summary: 'Estado Actualizado',
      detail: `El ejemplar "${book.titulo}" fue actualizado a estado ${val.estadoDisponibilidad}.`,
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

  protected registerLoan(): void {
    if (this.circulationForm.invalid) {
      this.circulationForm.markAllAsTouched();
      return;
    }

    const { matricula, codigoEjemplar } = this.circulationForm.getRawValue();

    this.movements.update((list) => [
      {
        id: `mov-${Date.now()}`,
        matricula,
        usuario: 'Lector Activo',
        libro: `Ejemplar [${codigoEjemplar}]`,
        tipo: 'ENTREGA',
        hora: 'Justo ahora',
        estado: 'A_TIEMPO',
      },
      ...list,
    ]);

    this.messageService.add({
      severity: 'success',
      summary: 'Préstamo Registrado',
      detail: `Préstamo registrado exitosamente para la matrícula ${matricula}.`,
    });

    this.circulationForm.reset();
  }

  protected onLogout(): void {
    this.authService.logout();
  }
}
