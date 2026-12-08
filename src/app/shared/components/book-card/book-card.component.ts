import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  BookCoverFallbackDirective,
  OFFICIAL_BOOK_COVER_PLACEHOLDER,
} from '../../directives/book-cover-fallback.directive';
import { AvailabilityBadgeComponent } from '../availability-badge/availability-badge.component';

/**
 * Contrato mínimo e independiente de lógica de negocio para renderizar
 * una tarjeta de libro en cualquier vista del catálogo o recomendaciones.
 */
export interface BookCardItem {
  id: string;
  titulo: string;
  autor: string;
  isbn?: string | null;
  editorial?: string | null;
  anioPublicacion?: number | null;
  categoria?: string | null;
  formato?: 'FISICO' | 'DIGITAL';
  portadaUrl?: string | null;
  availableCopies: number;
  loanedCopies?: number;
  totalCopies?: number;
  ubicacionPasillo?: string | null;
  ubicacionEstante?: string | null;
  /** Etiqueta del catálogo público; si existe, manda sobre el cálculo por copias. */
  etiquetaDisponibilidad?: 'DISPONIBLE_AHORA' | 'PRESTAMO_EN_SALA' | 'NO_DISPONIBLE';
}

function conPrefijo(valor: string | null | undefined, prefijo: string): string | null {
  const limpio = valor?.trim();
  if (!limpio) {
    return null;
  }
  return limpio.toLowerCase().startsWith(prefijo.toLowerCase()) ? limpio : `${prefijo} ${limpio}`;
}

/**
 * Tarjeta atómica reutilizable de ejemplar bibliográfico (RF-12 / Sec. 16.3 y 16.4).
 *
 * - Portada protegida con `BookCoverFallbackDirective` hacia el placeholder oficial de Biblio-TK.
 * - Indicador de disponibilidad integrado con `AvailabilityBadgeComponent`.
 * - Título truncado a máximo 2 líneas (`line-clamp-2`).
 * - Código ISBN y ubicación rápida (Pasillo / Estante) con tipografía monoespaciada (`font-mono`).
 * - Totalmente desacoplada de servicios de negocio: se comunica únicamente vía `input()` y `output()`.
 */
@Component({
  selector: 'app-book-card',
  standalone: true,
  imports: [AvailabilityBadgeComponent, BookCoverFallbackDirective],
  templateUrl: './book-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookCardComponent<T extends BookCardItem = BookCardItem> {
  readonly book = input.required<T>();
  readonly isFavorite = input<boolean>(false);
  readonly recommendationReason = input<string | null>(null);
  readonly showFavoriteButton = input<boolean>(true);
  readonly actionLabel = input<string>('Ver detalle y ubicación');

  readonly selected = output<T>();
  readonly favoriteToggled = output<{ bookId: string; event: Event }>();

  protected readonly coverUrl = computed(
    () => this.book().portadaUrl?.trim() || OFFICIAL_BOOK_COVER_PLACEHOLDER,
  );

  protected readonly formattedIsbn = computed(() => {
    const raw = this.book().isbn?.trim();
    return raw ? `ISBN ${raw}` : 'Sin ISBN';
  });

  protected readonly pasilloLabel = computed(() =>
    conPrefijo(this.book().ubicacionPasillo, 'Pasillo'),
  );

  protected readonly estanteLabel = computed(() =>
    conPrefijo(this.book().ubicacionEstante, 'Estante'),
  );

  protected onSelect(): void {
    this.selected.emit(this.book());
  }

  protected onSpaceSelect(event: Event): void {
    event.preventDefault();
    this.onSelect();
  }

  protected onToggleFavorite(event: Event): void {
    event.stopPropagation();
    this.favoriteToggled.emit({ bookId: this.book().id, event });
  }
}
