import { Injectable, inject, signal } from '@angular/core';
import { BookCatalogService, BookExtendedItem } from '../../../core/services/book-catalog.service';

export interface RecommendedBookItem {
  book: BookExtendedItem;
  reason: string;
}

@Injectable({
  providedIn: 'root',
})
export class CatalogDetailService {
  private readonly bookCatalog = inject(BookCatalogService);

  readonly book = signal<BookExtendedItem | null>(null);
  readonly recommendations = signal<RecommendedBookItem[]>([]);
  readonly loading = signal<boolean>(false);
  readonly notFound = signal<boolean>(false);

  async loadBookDetail(bookId: string): Promise<void> {
    const id = bookId.trim();
    if (!id) {
      this.book.set(null);
      this.recommendations.set([]);
      this.notFound.set(true);
      return;
    }

    this.loading.set(true);
    this.notFound.set(false);

    try {
      const detalle = await this.bookCatalog.getBookById(id);
      if (!detalle) {
        this.book.set(null);
        this.recommendations.set([]);
        this.notFound.set(true);
        return;
      }

      this.book.set(detalle);
      const sugerencias = this.bookCatalog.getRecommendationsForBook(detalle, 6);
      this.recommendations.set(sugerencias);
    } finally {
      this.loading.set(false);
    }
  }
}
