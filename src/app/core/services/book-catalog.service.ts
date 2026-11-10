import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../api/api';
import { createBookInventoryBatch } from '../api/fn/libros/create-book-inventory-batch';
import { getBooksInventory } from '../api/fn/libros/get-books-inventory';
import { lookupBookByIsbn } from '../api/fn/libros/lookup-book-by-isbn';
import { updateBookCopyStatus } from '../api/fn/libros/update-book-copy-status';
import { CreateBookInventoryDto } from '../api/models/create-book-inventory-dto';
import { CreatedBookBatchResponseDto } from '../api/models/created-book-batch-response-dto';
import { InventoryBookItemDto } from '../api/models/inventory-book-item-dto';
import { IsbnLookupResponseDto } from '../api/models/isbn-lookup-response-dto';
import { UpdateCopyStatusDto } from '../api/models/update-copy-status-dto';

export interface BookExtendedItem extends InventoryBookItemDto {
  dewey?: string;
  ubicacionPasillo?: string;
  ubicacionEstante?: string;
  rating?: number;
  reviewCount?: number;
  estadoEtiqueta?: 'DISPONIBLE' | 'STOCK_BAJO' | 'EN_PRESTAMO' | 'RESTRINGIDO' | 'MANTENIMIENTO';
  sinopsis?: string;
}

export interface CatalogStats {
  totalTitulos: number;
  ejemplaresFisicos: number;
  prestamosActivos: number;
  enRestauracion: number;
}

const DEFAULT_COVER =
  'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?q=80&w=600&auto=format&fit=crop';

@Injectable({
  providedIn: 'root',
})
export class BookCatalogService {
  private readonly api = inject(Api);

  readonly books = signal<BookExtendedItem[]>([]);
  readonly totalItems = signal<number>(0);
  readonly currentPage = signal<number>(1);
  readonly pageSize = signal<number>(9);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalItems() / this.pageSize())));
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  // Filtros activos
  readonly searchTerm = signal<string>('');
  readonly selectedCategory = signal<string | null>(null);
  readonly selectedTopic = signal<string | null>(null);
  readonly selectedAvailability = signal<string | null>(null);
  readonly selectedFormat = signal<'TODOS' | 'FISICO' | 'DIGITAL'>('TODOS');
  readonly selectedAisle = signal<string | null>(null);

  // Estadísticas computadas exclusivamente desde datos reales
  readonly stats = computed<CatalogStats>(() => {
    const list = this.books();
    const totalTitulos = this.totalItems() || list.length;
    const ejemplaresFisicos = list.reduce((acc, b) => acc + (b.totalCopies || 0), 0);
    const prestamosActivos = list.reduce((acc, b) => acc + (b.loanedCopies || 0), 0);
    const enRestauracion = list.reduce((acc, b) => acc + (b.unavailableCopies || 0), 0);

    return {
      totalTitulos,
      ejemplaresFisicos,
      prestamosActivos,
      enRestauracion,
    };
  });

  // Libros filtrados reactivamente
  readonly filteredBooks = computed<BookExtendedItem[]>(() => {
    let result = this.books();
    const search = this.searchTerm().trim().toLowerCase();
    const cat = this.selectedCategory();
    const topic = this.selectedTopic();
    const avail = this.selectedAvailability();
    const fmt = this.selectedFormat();
    const aisle = this.selectedAisle();

    if (search) {
      result = result.filter(
        (b) =>
          b.titulo.toLowerCase().includes(search) ||
          b.autor.toLowerCase().includes(search) ||
          (b.isbn && b.isbn.toLowerCase().includes(search)) ||
          (b.editorial && b.editorial.toLowerCase().includes(search)),
      );
    }

    if (cat) {
      result = result.filter((b) => b.categoria?.toLowerCase().includes(cat.toLowerCase()));
    }

    if (topic) {
      result = result.filter(
        (b) =>
          b.categoria?.toLowerCase().includes(topic.toLowerCase()) ||
          b.titulo.toLowerCase().includes(topic.toLowerCase()),
      );
    }

    if (avail === 'DISPONIBLE') {
      result = result.filter((b) => b.availableCopies > 0);
    } else if (avail === 'PRESTAMO') {
      result = result.filter((b) => b.loanedCopies > 0);
    } else if (avail === 'STOCK_BAJO') {
      result = result.filter((b) => b.availableCopies === 1);
    }

    if (fmt === 'FISICO') {
      result = result.filter((b) => b.formato === 'FISICO');
    } else if (fmt === 'DIGITAL') {
      result = result.filter((b) => b.formato === 'DIGITAL');
    }

    if (aisle) {
      result = result.filter((b) =>
        b.ubicacionPasillo?.toLowerCase().includes(aisle.toLowerCase()),
      );
    }

    return result;
  });

  // Paginación de libros visibles
  readonly paginatedBooks = computed<BookExtendedItem[]>(() => {
    const all = this.filteredBooks();
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return all.slice(start, start + size);
  });

  constructor() {
    void this.loadFromApi();
  }

  async loadFromApi(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const response = await this.api.invoke(getBooksInventory, {
        page: this.currentPage(),
        limit: 100,
        search: this.searchTerm() || undefined,
        categoria: this.selectedCategory() || undefined,
      });

      if (response && response.data && response.data.length > 0) {
        const mapped: BookExtendedItem[] = response.data.map((item) => ({
          ...item,
          portadaUrl: item.portadaUrl || DEFAULT_COVER,
          dewey: item.isbn ? `005.${item.isbn.slice(-2)} LIB` : '000.00 GEN',
          ubicacionPasillo: 'Pasillo A',
          ubicacionEstante: 'Estante 01',
          rating: 5.0,
          reviewCount: 0,
          formato: item.formato,
          estadoEtiqueta:
            item.availableCopies > 1
              ? 'DISPONIBLE'
              : item.availableCopies === 1
                ? 'STOCK_BAJO'
                : item.loanedCopies > 0
                  ? 'EN_PRESTAMO'
                  : 'RESTRINGIDO',
          sinopsis: `Obra catalogada dentro de ${item.categoria ?? 'acervo general'}.`,
        }));

        this.books.set(mapped);
        this.totalItems.set(response.meta?.totalItems ?? mapped.length);
      } else {
        this.books.set([]);
        this.totalItems.set(0);
      }
    } catch (error: unknown) {
      this.error.set(this.describeApiError(error));
      // Conserva los libros ya cargados para no vaciar el inventario ante un fallo transitorio.
    } finally {
      this.loading.set(false);
    }
  }

  async lookupIsbn(isbn: string): Promise<IsbnLookupResponseDto | null> {
    try {
      return await this.api.invoke(lookupBookByIsbn, { isbn });
    } catch {
      return null;
    }
  }

  async registerBookInventory(
    dto: CreateBookInventoryDto,
  ): Promise<CreatedBookBatchResponseDto | null> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await this.api.invoke(createBookInventoryBatch, {
        body: dto,
      });

      const newBook: BookExtendedItem = {
        ...response.book,
        editorial: response.book.editorial ?? dto.editorial ?? null,
        categoria: response.book.categoria ?? dto.categoria ?? null,
        anioPublicacion: response.book.anioPublicacion ?? dto.anioPublicacion ?? null,
        isbn: response.book.isbn ?? dto.isbn ?? null,
        portadaUrl: response.book.portadaUrl || dto.portadaUrl || DEFAULT_COVER,
        totalCopies: response.copies.length,
        availableCopies: response.copies.filter((c) => c.estado === 'DISPONIBLE').length,
        loanedCopies: response.copies.filter((c) => c.estado === 'PRESTADO').length,
        unavailableCopies: response.copies.filter(
          (c) => c.estado !== 'DISPONIBLE' && c.estado !== 'PRESTADO',
        ).length,
        dewey: dto.isbn ? `005.${dto.isbn.slice(-2)} LIB` : '000.00 GEN',
        ubicacionPasillo: dto.pasillo,
        ubicacionEstante: dto.estante,
        rating: 5.0,
        reviewCount: 0,
        estadoEtiqueta: 'DISPONIBLE',
        sinopsis: dto.observacionesCondicion || 'Nuevo material dado de alta en inventario.',
      };

      this.books.update((prev) => [newBook, ...prev]);
      this.totalItems.update((n) => n + 1);

      return response;
    } catch (error: unknown) {
      this.error.set(this.describeApiError(error));
      return null;
    } finally {
      this.loading.set(false);
    }
  }

  async updateCopy(copyId: string, dto: UpdateCopyStatusDto): Promise<boolean> {
    try {
      await this.api.invoke(updateBookCopyStatus, { id: copyId, body: dto });
      await this.loadFromApi();
      return true;
    } catch {
      return false;
    }
  }

  setSearch(query: string): void {
    this.searchTerm.set(query);
    this.currentPage.set(1);
  }

  setCategory(cat: string | null): void {
    this.selectedCategory.set(this.selectedCategory() === cat ? null : cat);
    this.currentPage.set(1);
  }

  setTopic(topic: string | null): void {
    this.selectedTopic.set(this.selectedTopic() === topic ? null : topic);
    this.currentPage.set(1);
  }

  setAvailability(avail: string | null): void {
    this.selectedAvailability.set(this.selectedAvailability() === avail ? null : avail);
    this.currentPage.set(1);
  }

  setFormat(fmt: 'TODOS' | 'FISICO' | 'DIGITAL'): void {
    this.selectedFormat.set(fmt);
    this.currentPage.set(1);
  }

  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.selectedCategory.set(null);
    this.selectedTopic.set(null);
    this.selectedAvailability.set(null);
    this.selectedFormat.set('TODOS');
    this.selectedAisle.set(null);
    this.currentPage.set(1);
  }

  private describeApiError(error: unknown): string {
    if (typeof error === 'object' && error !== null) {
      const record = error as Record<string, unknown>;
      const body = record['error'];

      if (typeof body === 'object' && body !== null) {
        const message = (body as Record<string, unknown>)['message'];
        if (Array.isArray(message)) {
          return message.map((item) => String(item)).join(' ');
        }
        if (typeof message === 'string' && message.trim().length > 0) {
          return message;
        }
      }

      if (typeof record['message'] === 'string' && record['message'].trim().length > 0) {
        return record['message'];
      }
    }

    return 'No fue posible registrar el libro en el inventario.';
  }
}
