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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../../../core/auth/auth.service';
import { BookExtendedItem } from '../../../../core/services/book-catalog.service';
import { AvailabilityBadgeComponent } from '../../../../shared/components/availability-badge/availability-badge.component';
import { BookCardComponent } from '../../../../shared/components/book-card/book-card.component';
import {
  BookCoverFallbackDirective,
  OFFICIAL_BOOK_COVER_PLACEHOLDER,
} from '../../../../shared/directives/book-cover-fallback.directive';
import { CatalogDetailService } from '../../services/catalog-detail.service';

@Component({
  selector: 'app-book-detail-page',
  standalone: true,
  imports: [
    RouterLink,
    ToastModule,
    BookCardComponent,
    AvailabilityBadgeComponent,
    BookCoverFallbackDirective,
  ],
  templateUrl: './book-detail-page.component.html',
  styles: [
    `
      @keyframes detalleEntrada {
        from {
          opacity: 0;
          transform: translateY(8px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      .detalle-entrada {
        animation: detalleEntrada 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }

      @media (prefers-reduced-motion: reduce) {
        .detalle-entrada {
          animation: none;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookDetailPageComponent implements OnInit {
  protected readonly detailService = inject(CatalogDetailService);
  protected readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly embedded = input<boolean>(false);
  readonly bookId = input<string | null>(null);
  readonly backRequested = output<void>();
  readonly bookSelected = output<string>();

  protected readonly user = this.authService.currentUser;
  protected readonly isAuthenticated = this.authService.isAuthenticated;

  protected readonly favorites = signal<Set<string>>(new Set());
  protected readonly fromInventory = signal<boolean>(false);

  protected readonly esDesdeInventario = computed(() => this.embedded() || this.fromInventory());
  protected readonly backRoute = computed(() =>
    this.esDesdeInventario() ? '/bibliotecario' : '/catalogo',
  );
  protected readonly backLabel = computed(() =>
    this.esDesdeInventario() ? 'Volver al inventario' : 'Volver al catálogo',
  );

  constructor() {
    effect(() => {
      if (!this.embedded()) return;
      const id = this.bookId();
      if (!id) return;
      void this.detailService.loadBookDetail(id);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  protected readonly coverSrc = computed(() => {
    const current = this.detailService.book();
    return current?.portadaUrl?.trim() || OFFICIAL_BOOK_COVER_PLACEHOLDER;
  });

  protected readonly disponibilidadPorcentaje = computed(() => {
    const current = this.detailService.book();
    if (!current || current.totalCopies <= 0) return 0;
    return Math.min(100, Math.round((current.availableCopies / current.totalCopies) * 100));
  });

  ngOnInit(): void {
    if (this.embedded()) return;

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      this.fromInventory.set(query.get('desde') === 'inventario');
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id') ?? '';
      void this.detailService.loadBookDetail(id);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  protected onBackClick(): void {
    if (this.embedded()) {
      this.backRequested.emit();
      return;
    }
    void this.router.navigate([this.backRoute()]);
  }

  protected onSelectRecommendation(book: BookExtendedItem): void {
    if (this.embedded()) {
      this.bookSelected.emit(book.id);
      return;
    }
    void this.router.navigate(['/catalogo', book.id], {
      queryParams: this.fromInventory() ? { desde: 'inventario' } : undefined,
    });
  }

  protected onFilterByCategory(categoria: string | null): void {
    if (this.embedded()) {
      this.backRequested.emit();
      return;
    }
    if (!categoria) {
      void this.router.navigate(['/catalogo']);
      return;
    }
    void this.router.navigate(['/catalogo'], { queryParams: { q: categoria } });
  }

  protected toggleFavorite(bookId: string): void {
    this.favorites.update((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) {
        next.delete(bookId);
      } else {
        next.add(bookId);
      }
      return next;
    });
  }

  protected onCardFavoriteToggled(payload: { bookId: string; event: Event }): void {
    this.toggleFavorite(payload.bookId);
  }

  protected async copiarIsbn(isbn: string | null): Promise<void> {
    if (!isbn) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(isbn);
      }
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

  protected onLogout(): void {
    this.authService.logout();
    void this.router.navigate(['/catalogo']);
  }
}
