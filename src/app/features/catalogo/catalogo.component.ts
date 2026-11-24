import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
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

interface UserActiveLoan {
  id: string;
  titulo: string;
  autor: string;
  isbn: string;
  fechaPrestamo: string;
  fechaDevolucion: string;
  diasRestantes: number;
  renovacionesDisponibles: number;
}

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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogoComponent implements OnInit {
  protected readonly catalogService = inject(BookCatalogService);
  protected readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  // Usuario actual
  protected readonly user = this.authService.currentUser;
  protected readonly isAuthenticated = this.authService.isAuthenticated;

  // Estado visual
  protected readonly viewMode = signal<'GRID' | 'LIST'>('GRID');
  protected readonly favorites = signal<Set<string>>(new Set());
  protected readonly selectedBook = signal<BookExtendedItem | null>(null);
  protected readonly showBookDialog = signal<boolean>(false);
  protected readonly showCredentialDialog = signal<boolean>(false);
  protected readonly showLoansDialog = signal<boolean>(false);
  protected readonly activeTab = signal<'CATALOGO' | 'CREDENCIAL' | 'PRESTAMOS'>('CATALOGO');

  // Input de búsqueda rápida
  protected searchInput = signal<string>('');

  // Préstamos activos del estudiante
  protected readonly studentLoans = signal<UserActiveLoan[]>([]);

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
    const list = this.catalogService.books();
    const map = new Map<string, number>();
    for (const b of list) {
      if (b.categoria) {
        map.set(b.categoria, (map.get(b.categoria) || 0) + 1);
      }
    }

    if (map.size > 0) {
      return Array.from(map.entries()).map(([name, count]) => ({
        name,
        count,
      }));
    }

    return [
      { name: 'Ingeniería de Software', count: 0 },
      { name: 'Arquitectura de Software', count: 0 },
      { name: 'Literatura Latinoamericana', count: 0 },
      { name: 'Divulgación Científica', count: 0 },
    ];
  });

  ngOnInit(): void {
    const termino = this.route.snapshot.queryParamMap.get('q')?.trim();
    if (termino) {
      this.searchInput.set(termino);
      this.catalogService.setSearch(termino);
    }
  }

  protected onSearch(): void {
    this.catalogService.setSearch(this.searchInput());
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

  protected openBookDetails(book: BookExtendedItem): void {
    void this.router.navigate(['/catalogo', book.id]);
  }

  protected onBookCardFavorite(payload: { bookId: string; event: Event }): void {
    this.toggleFavorite(payload.bookId, payload.event);
  }

  protected openCredentialModal(): void {
    if (!this.isAuthenticated()) {
      this.messageService.add({
        severity: 'info',
        summary: 'Inicio de Sesión Requerido',
        detail: 'Inicia sesión con tu matrícula institucional para ver tu credencial digital.',
      });
      void this.router.navigate(['/login']);
      return;
    }
    this.showCredentialDialog.set(true);
  }

  protected openLoansModal(): void {
    if (!this.isAuthenticated()) {
      this.messageService.add({
        severity: 'info',
        summary: 'Inicio de Sesión Requerido',
        detail: 'Inicia sesión para consultar tus préstamos activos.',
      });
      void this.router.navigate(['/login']);
      return;
    }
    this.showLoansDialog.set(true);
  }

  protected renewStudentLoan(loanId: string): void {
    this.studentLoans.update((loans) =>
      loans.map((l) => {
        if (l.id === loanId && l.renovacionesDisponibles > 0) {
          return {
            ...l,
            diasRestantes: l.diasRestantes + 7,
            fechaDevolucion: 'Renovado (+7 días)',
            renovacionesDisponibles: l.renovacionesDisponibles - 1,
          };
        }
        return l;
      }),
    );

    this.messageService.add({
      severity: 'success',
      summary: 'Préstamo Renovado',
      detail: 'Tu préstamo ha sido extendido por 7 días naturales.',
    });
  }

  protected onLogout(): void {
    this.authService.logout();
    this.messageService.add({
      severity: 'info',
      summary: 'Sesión Finalizada',
      detail: 'Has cerrado sesión correctamente.',
    });
  }
}
