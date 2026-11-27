import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../core/auth/auth.service';
import { BookCatalogService, BookExtendedItem } from '../../core/services/book-catalog.service';
import { AvailabilityBadgeComponent } from '../../shared/components/availability-badge/availability-badge.component';
import { BookCardComponent } from '../../shared/components/book-card/book-card.component';
import { BookCoverFallbackDirective } from '../../shared/directives/book-cover-fallback.directive';
import { MisPrestamosService } from '../lector/services/mis-prestamos.service';

@Component({
  selector: 'app-catalogo',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    ButtonModule,
    TagModule,
    DialogModule,
    ToastModule,
    BookCardComponent,
    AvailabilityBadgeComponent,
    BookCoverFallbackDirective,
  ],
  templateUrl: './catalogo.component.html',
  styleUrl: './catalogo.component.css',
  host: {
    '(document:keydown.escape)': 'closeMobileMenu()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogoComponent implements OnInit {
  protected readonly catalogService = inject(BookCatalogService);
  protected readonly authService = inject(AuthService);
  private readonly misPrestamos = inject(MisPrestamosService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly searchSubject = new Subject<string>();

  // Usuario actual
  protected readonly user = this.authService.currentUser;
  protected readonly isAuthenticated = this.authService.isAuthenticated;

  // Estado visual
  protected readonly viewMode = signal<'GRID' | 'LIST'>('GRID');
  protected readonly isMobileMenuOpen = signal<boolean>(false);
  protected readonly favorites = signal<Set<string>>(new Set());
  protected readonly selectedBook = signal<BookExtendedItem | null>(null);
  protected readonly showBookDialog = signal<boolean>(false);
  protected readonly showLoginRequiredDialog = signal<boolean>(false);
  protected readonly pendingBookSelected = signal<BookExtendedItem | null>(null);

  // Input de búsqueda rápida
  protected searchInput = signal<string>('');

  // Datos reales del lector autenticado
  protected readonly lector = computed(() => {
    const usuario = this.user();
    return usuario?.rol === 'LECTOR' ? usuario : null;
  });
  protected readonly prestamosActivos = computed(
    () => this.misPrestamos.panel()?.prestamosActivosCount ?? null,
  );

  // Temas populares alineados a los géneros del acervo
  protected readonly popularTopics = [
    'Ingeniería de Software',
    'Arquitectura de Software',
    'Literatura Latinoamericana',
    'Divulgación Científica',
    'Ensayo',
    'Historia Regional',
  ];

  // Categorías con conteos dinámicos reales derivados de la base de datos
  protected readonly categories = computed(() => {
    const map = new Map<string, number>();
    for (const b of this.catalogService.books()) {
      if (b.categoria) {
        map.set(b.categoria, (map.get(b.categoria) || 0) + 1);
      }
    }

    const conocidas = this.catalogService.knownCategories();
    const nombres = conocidas.length > 0 ? conocidas : [...map.keys()];

    if (nombres.length > 0) {
      return nombres.map((name) => ({ name, count: map.get(name) ?? 0 }));
    }

    return [
      { name: 'Ingeniería de Software', count: 0 },
      { name: 'Arquitectura de Software', count: 0 },
      { name: 'Literatura Latinoamericana', count: 0 },
      { name: 'Divulgación Científica', count: 0 },
    ];
  });

  protected readonly firstResult = computed(() => {
    const total = this.catalogService.totalItems();
    if (total === 0) return 0;
    return (this.catalogService.currentPage() - 1) * this.catalogService.pageSize() + 1;
  });

  protected readonly lastResult = computed(() =>
    Math.min(
      this.catalogService.currentPage() * this.catalogService.pageSize(),
      this.catalogService.totalItems(),
    ),
  );

  protected readonly pageNumbers = computed(() =>
    Array.from({ length: this.catalogService.totalPages() }, (_, index) => index + 1),
  );

  protected readonly skeletonItems = [1, 2, 3, 4, 5, 6, 7, 8];

  ngOnInit(): void {
    if (this.lector()) {
      void this.misPrestamos.cargar();
    }

    this.searchSubject
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((termino) => {
        this.catalogService.setSearch(termino);
      });

    const termino = this.route.snapshot.queryParamMap.get('q')?.trim();
    if (termino) {
      this.searchInput.set(termino);
      this.catalogService.setSearch(termino);
    }
  }

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchInput.set(value);
    this.searchSubject.next(value);
  }

  protected onSearch(): void {
    this.searchSubject.next(this.searchInput());
  }

  protected clearSearch(): void {
    this.searchInput.set('');
    this.searchSubject.next('');
  }

  protected retryLoad(): void {
    void this.catalogService.loadFromApi();
  }

  protected onSelectTopic(topic: string): void {
    if (this.catalogService.selectedTopic() === topic) {
      this.catalogService.setTopic(null);
    } else {
      this.catalogService.setTopic(topic);
    }
  }

  protected onSelectCategory(catName: string): void {
    this.catalogService.setCategory(catName);
  }

  protected onSetAvailability(avail: string): void {
    this.catalogService.setAvailability(avail);
  }

  protected onOnlyAvailableChange(event: Event): void {
    this.catalogService.setOnlyAvailable((event.target as HTMLInputElement).checked);
  }

  protected onResetFilters(): void {
    this.searchInput.set('');
    this.catalogService.clearFilters();
  }

  protected toggleFavorite(bookId: string, event: Event): void {
    event.stopPropagation();
    this.favorites.update((set) => {
      const next = new Set(set);
      if (next.has(bookId)) {
        next.delete(bookId);
      } else {
        next.add(bookId);
      }
      return next;
    });
  }

  protected onBookSelected(book: BookExtendedItem): void {
    if (!this.isAuthenticated()) {
      this.pendingBookSelected.set(book);
      this.showLoginRequiredDialog.set(true);
      return;
    }

    this.openBookDetails(book);
  }

  protected goToLogin(): void {
    const book = this.pendingBookSelected();
    this.showLoginRequiredDialog.set(false);

    if (book) {
      void this.router.navigate(['/login'], {
        queryParams: { returnUrl: `/catalogo/${book.id}` },
      });
      return;
    }

    void this.router.navigate(['/login']);
  }

  protected openBookDetails(book: BookExtendedItem): void {
    void this.router.navigate(['/catalogo', book.id]);
  }

  protected onBookCardFavorite(payload: { bookId: string; event: Event }): void {
    this.toggleFavorite(payload.bookId, payload.event);
  }

  protected toggleMobileMenu(): void {
    this.isMobileMenuOpen.update((open) => !open);
  }

  protected closeMobileMenu(): void {
    if (this.isMobileMenuOpen()) {
      this.isMobileMenuOpen.set(false);
    }
  }

  protected onLogout(): void {
    this.closeMobileMenu();
    this.authService.logout();
    this.messageService.add({
      severity: 'info',
      summary: 'Sesión Finalizada',
      detail: 'Has cerrado sesión correctamente.',
    });
  }
}
