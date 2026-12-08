import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import type { EjemplarPublicoDetalleDto } from '../../../../core/api/models/ejemplar-publico-detalle-dto';
import { AvailabilityBadgeComponent } from '../../../../shared/components/availability-badge/availability-badge.component';
import { BookCardComponent } from '../../../../shared/components/book-card/book-card.component';
import {
  BookCoverFallbackDirective,
  OFFICIAL_BOOK_COVER_PLACEHOLDER,
} from '../../../../shared/directives/book-cover-fallback.directive';
import { SiteNavbarComponent } from '../../../../shared/components/site-navbar/site-navbar.component';
import { LibroRecomendado } from '../../models/libro-catalogo';
import { CatalogDetailService } from '../../services/catalog-detail.service';

const ESTADOS_EJEMPLAR: Record<
  EjemplarPublicoDetalleDto['estado'],
  { texto: string; clase: string }
> = {
  DISPONIBLE: {
    texto: 'Disponible',
    clase:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  PRESTADO: {
    texto: 'Prestado',
    clase:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  SOLO_SALA: {
    texto: 'Solo en sala',
    clase:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  },
  EN_REPARACION: {
    texto: 'En reparación',
    clase:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

const EJEMPLARES_INICIALES = 5;

/** Ficha pública de un libro (RF-12, RF-13). El personal la usa embebida en el inventario. */
@Component({
  selector: 'app-book-detail-page',
  standalone: true,
  imports: [
    ToastModule,
    BookCardComponent,
    AvailabilityBadgeComponent,
    BookCoverFallbackDirective,
    SiteNavbarComponent,
  ],
  providers: [CatalogDetailService],
  templateUrl: './book-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookDetailPageComponent implements OnInit {
  protected readonly detalle = inject(CatalogDetailService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly embedded = input<boolean>(false);
  readonly bookId = input<string | null>(null);
  readonly backRequested = output<void>();
  readonly bookSelected = output<string>();

  private readonly fromInventory = signal(false);
  private readonly rutaActual = signal('/catalogo');

  protected readonly esDesdeInventario = computed(() => this.embedded() || this.fromInventory());
  protected readonly textoVolver = computed(() =>
    this.esDesdeInventario() ? 'Volver al inventario' : 'Volver al catálogo',
  );
  protected readonly returnUrl = computed(() => this.rutaActual());

  protected readonly portada = computed(
    () => this.detalle.ficha()?.portadaUrl?.trim() || OFFICIAL_BOOK_COVER_PLACEHOLDER,
  );
  protected readonly autores = computed(
    () =>
      this.detalle
        .ficha()
        ?.autores.map((autor) => autor.nombreCompleto)
        .join(', ') || 'Autor no registrado',
  );
  protected readonly ubicacionPrincipal = computed(
    () => this.detalle.ficha()?.ubicacionesDisponibles[0] ?? null,
  );
  protected readonly mostrarTodosEjemplares = signal(false);
  protected readonly ejemplaresVisibles = computed<EjemplarPublicoDetalleDto[]>(() => {
    const todos = this.detalle.ficha()?.ejemplares ?? [];
    return this.mostrarTodosEjemplares() ? todos : todos.slice(0, EJEMPLARES_INICIALES);
  });
  protected readonly tieneMasEjemplares = computed(
    () => (this.detalle.ficha()?.ejemplares.length ?? 0) > EJEMPLARES_INICIALES,
  );

  constructor() {
    effect(() => {
      if (!this.embedded()) return;
      const id = this.bookId();
      if (id) {
        this.mostrarTodosEjemplares.set(false);
        void this.detalle.cargar(id);
      }
    });
  }

  ngOnInit(): void {
    if (this.embedded()) return;

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      this.fromInventory.set(query.get('desde') === 'inventario');
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id') ?? '';
      this.rutaActual.set(`/catalogo/${id}`);
      this.mostrarTodosEjemplares.set(false);
      void this.detalle.cargar(id);
      this.subir();
    });
  }

  protected alternarEjemplares(): void {
    this.mostrarTodosEjemplares.update((mostrar) => !mostrar);
  }

  protected estadoEjemplar(estado: EjemplarPublicoDetalleDto['estado']) {
    return ESTADOS_EJEMPLAR[estado] ?? { texto: estado, clase: 'border-line text-ink-secondary' };
  }

  protected volver(): void {
    if (this.embedded()) {
      this.backRequested.emit();
      return;
    }
    void this.router.navigate([this.fromInventory() ? '/bibliotecario' : '/catalogo']);
  }

  protected abrirRecomendacion(libro: LibroRecomendado): void {
    if (this.embedded()) {
      this.bookSelected.emit(libro.id);
      return;
    }
    void this.router.navigate(['/catalogo', libro.id], {
      queryParams: this.fromInventory() ? { desde: 'inventario' } : undefined,
    });
  }

  protected async copiarIsbn(isbn: string | null): Promise<void> {
    if (!isbn) return;
    try {
      await navigator.clipboard.writeText(isbn);
      this.messageService.add({
        severity: 'success',
        summary: 'ISBN copiado',
        detail: `Código ${isbn} copiado al portapapeles.`,
        life: 3000,
      });
    } catch {
      this.messageService.add({
        severity: 'info',
        summary: 'ISBN del libro',
        detail: isbn,
        life: 3000,
      });
    }
  }

  private subir(): void {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // jsdom no implementa scrollTo.
    }
  }
}
