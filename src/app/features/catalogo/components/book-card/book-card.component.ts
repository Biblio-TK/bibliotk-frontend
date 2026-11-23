import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { BookExtendedItem } from '../../../../core/services/book-catalog.service';

const FALLBACK_COVER =
  'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?q=80&w=600&auto=format&fit=crop';

@Component({
  selector: 'app-book-card',
  standalone: true,
  templateUrl: './book-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookCardComponent {
  readonly book = input.required<BookExtendedItem>();
  readonly isFavorite = input<boolean>(false);
  readonly recommendationReason = input<string | null>(null);
  readonly showFavoriteButton = input<boolean>(true);

  readonly selected = output<BookExtendedItem>();
  readonly favoriteToggled = output<{ bookId: string; event: Event }>();

  protected readonly coverError = signal<boolean>(false);

  protected get coverSrc(): string {
    if (this.coverError()) return FALLBACK_COVER;
    return this.book().portadaUrl || FALLBACK_COVER;
  }

  protected onSelect(): void {
    this.selected.emit(this.book());
  }

  protected onToggleFavorite(event: Event): void {
    event.stopPropagation();
    this.favoriteToggled.emit({ bookId: this.book().id, event });
  }

  protected onImageError(): void {
    this.coverError.set(true);
  }
}
