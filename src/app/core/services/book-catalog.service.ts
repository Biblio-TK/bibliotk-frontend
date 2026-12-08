import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../api/api';
import { obtenerDetalleLibroCatalogo } from '../api/fn/catalogo/obtener-detalle-libro-catalogo';
import { createBookInventoryBatch } from '../api/fn/libros/create-book-inventory-batch';
import {
  type GetBooksInventory$Params,
  getBooksInventory,
} from '../api/fn/libros/get-books-inventory';
import { lookupBookByIsbn } from '../api/fn/libros/lookup-book-by-isbn';
import { updateBookCopyStatus } from '../api/fn/libros/update-book-copy-status';
import { CreateBookInventoryDto } from '../api/models/create-book-inventory-dto';
import { CreatedBookBatchResponseDto } from '../api/models/created-book-batch-response-dto';
import { EjemplarPublicoDetalleDto } from '../api/models/ejemplar-publico-detalle-dto';
import { InventoryBookItemDto } from '../api/models/inventory-book-item-dto';
import { IsbnLookupResponseDto } from '../api/models/isbn-lookup-response-dto';
import { UpdateCopyStatusDto } from '../api/models/update-copy-status-dto';
import { OFFICIAL_BOOK_COVER_PLACEHOLDER } from '../../shared/directives/book-cover-fallback.directive';
import { esCancelacionMfa } from './api-error.util';

export interface BookExtendedItem extends InventoryBookItemDto {
  dewey?: string;
  salaBiblioteca?: string;
  ubicacionPasillo?: string;
  ubicacionEstante?: string;
  ubicacionNivel?: string;
  rating?: number;
  reviewCount?: number;
  estadoEtiqueta?: 'DISPONIBLE' | 'STOCK_BAJO' | 'EN_PRESTAMO' | 'RESTRINGIDO' | 'MANTENIMIENTO';
  sinopsis?: string;
}

export type CatalogSortOption = 'relevance' | 'year' | 'title' | 'availability';
export type CatalogEstadoParam = NonNullable<GetBooksInventory$Params['estado']>;
export type CatalogAdquisicionParam = NonNullable<GetBooksInventory$Params['adquisicion']>;

export interface CatalogStats {
  totalTitulos: number;
  ejemplaresFisicos: number;
  prestamosActivos: number;
  enRestauracion: number;
}

const DEFAULT_COVER = OFFICIAL_BOOK_COVER_PLACEHOLDER;

@Injectable({
  providedIn: 'root',
})
export class BookCatalogService {
  private readonly api = inject(Api);

  readonly books = signal<BookExtendedItem[]>([]);
  readonly totalItems = signal<number>(0);
  readonly currentPage = signal<number>(1);
  readonly pageSize = signal<number>(12);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalItems() / this.pageSize())));
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  // Filtros activos
  readonly searchTerm = signal<string>('');
  readonly selectedCategory = signal<string | null>(null);
  readonly selectedTopic = signal<string | null>(null);
  readonly selectedAvailability = signal<string | null>(null);
  readonly onlyAvailable = signal<boolean>(false);
  readonly knownCategories = signal<string[]>([]);
  readonly selectedFormat = signal<'TODOS' | 'FISICO' | 'DIGITAL'>('TODOS');
  readonly selectedAcquisition = signal<CatalogAdquisicionParam | null>(null);
  readonly selectedAisle = signal<string | null>(null);
  readonly sortBy = signal<CatalogSortOption>('relevance');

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

  // La búsqueda, categoría, disponibilidad y formato se resuelven en el servidor.
  // Aquí solo se aplican filtros locales que no tienen parámetro en la API.
  readonly filteredBooks = computed<BookExtendedItem[]>(() => {
    let result = this.books();
    const topic = this.selectedTopic();
    const avail = this.selectedAvailability();
    const aisle = this.selectedAisle();

    if (topic) {
      result = result.filter(
        (b) =>
          b.categoria?.toLowerCase().includes(topic.toLowerCase()) ||
          b.titulo.toLowerCase().includes(topic.toLowerCase()),
      );
    }

    if (avail === 'STOCK_BAJO') {
      result = result.filter((b) => b.availableCopies === 1);
    }

    if (aisle) {
      result = result.filter((b) =>
        b.ubicacionPasillo?.toLowerCase().includes(aisle.toLowerCase()),
      );
    }

    const sort = this.sortBy();
    if (sort === 'title') {
      return [...result].sort((a, b) =>
        a.titulo.localeCompare(b.titulo, 'es', { sensitivity: 'base' }),
      );
    }
    if (sort === 'year') {
      return [...result].sort((a, b) => (b.anioPublicacion ?? 0) - (a.anioPublicacion ?? 0));
    }
    if (sort === 'availability') {
      return [...result].sort((a, b) => b.availableCopies - a.availableCopies);
    }

    return result;
  });

  // El backend ya devuelve la página solicitada; no se vuelve a cortar en cliente.
  readonly paginatedBooks = computed<BookExtendedItem[]>(() => this.filteredBooks());

  private loadSequence = 0;

  constructor() {
    void this.loadFromApi();
    void this.loadKnownCategories();
  }

  /** Carga el catálogo completo en segundo plano para alimentar el selector de categorías. */
  private async loadKnownCategories(): Promise<void> {
    const resultados = await this.loadFromApi({
      page: 1,
      limit: 100,
      search: '',
      categoria: null,
      estado: undefined,
      formato: undefined,
      adquisicion: undefined,
      silent: true,
    });

    const categorias = new Set<string>();
    for (const libro of resultados) {
      if (libro.categoria?.trim()) {
        categorias.add(libro.categoria.trim());
      }
    }

    if (categorias.size > 0) {
      this.knownCategories.set([...categorias].sort((a, b) => a.localeCompare(b, 'es')));
    }
  }

  /**
   * Consulta `GET /libros/inventario` con paginación y filtros en servidor.
   * `silent` permite búsquedas puntuales (p. ej. ficha de detalle) sin alterar la vista.
   */
  async loadFromApi(overrides?: {
    page?: number;
    limit?: number;
    search?: string;
    categoria?: string | null;
    estado?: CatalogEstadoParam | undefined;
    formato?: 'FISICO' | 'DIGITAL' | undefined;
    adquisicion?: CatalogAdquisicionParam | undefined;
    silent?: boolean;
  }): Promise<BookExtendedItem[]> {
    const silent = overrides?.silent ?? false;
    const sequence = silent ? this.loadSequence : ++this.loadSequence;

    if (!silent) {
      this.loading.set(true);
      this.error.set(null);
    }

    const params = {
      page: overrides?.page ?? this.currentPage(),
      limit: overrides?.limit ?? this.pageSize(),
      search: overrides?.search !== undefined ? overrides.search : this.searchTerm() || undefined,
      categoria:
        overrides?.categoria !== undefined
          ? (overrides.categoria ?? undefined)
          : this.selectedCategory() || undefined,
      estado: overrides?.estado !== undefined ? overrides.estado : this.resolverEstadoParam(),
      formato: overrides?.formato !== undefined ? overrides.formato : this.resolverFormatoParam(),
      adquisicion:
        overrides?.adquisicion !== undefined
          ? overrides.adquisicion
          : (this.selectedAcquisition() ?? undefined),
    };

    try {
      const response = await this.api.invoke(getBooksInventory, params);

      if (sequence !== this.loadSequence) {
        return [];
      }

      const mapped: BookExtendedItem[] =
        response && response.data && response.data.length > 0 ? this.mapBooks(response.data) : [];

      if (!silent) {
        this.books.set(mapped);
        this.totalItems.set(response?.meta?.totalItems ?? mapped.length);
      }

      return mapped;
    } catch (error: unknown) {
      if (!silent && sequence === this.loadSequence) {
        this.error.set(this.describeApiError(error));
        // Conserva los libros ya cargados para no vaciar el inventario ante un fallo transitorio.
      }
      return [];
    } finally {
      if (!silent && sequence === this.loadSequence) {
        this.loading.set(false);
      }
    }
  }

  private resolverEstadoParam(): CatalogEstadoParam | undefined {
    if (this.onlyAvailable()) {
      return 'DISPONIBLE';
    }

    const avail = this.selectedAvailability();
    if (avail === 'PRESTAMO') {
      return 'PRESTADO';
    }
    if (
      avail === 'DISPONIBLE' ||
      avail === 'PRESTADO' ||
      avail === 'SOLO_SALA' ||
      avail === 'EN_REPARACION' ||
      avail === 'EXTRAVIADO' ||
      avail === 'BAJA'
    ) {
      return avail;
    }

    return undefined;
  }

  private resolverFormatoParam(): 'FISICO' | 'DIGITAL' | undefined {
    const formato = this.selectedFormat();
    return formato === 'TODOS' ? undefined : formato;
  }

  private mapBooks(items: InventoryBookItemDto[]): BookExtendedItem[] {
    return items.map((item) => ({
      ...item,
      portadaUrl: item.portadaUrl || DEFAULT_COVER,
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
    }));
  }

  /** Alias público requerido por la especificación del catálogo. */
  loadBooks(): void {
    void this.loadFromApi();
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
        dewey: dto.signaturaTopografica?.trim() || undefined,
        ubicacionPasillo: dto.pasillo?.trim() || undefined,
        ubicacionEstante: dto.estante?.trim() || undefined,
        ubicacionNivel: dto.nivelRepisa?.trim() || undefined,
        rating: 5.0,
        reviewCount: 0,
        estadoEtiqueta: 'DISPONIBLE',
        sinopsis: dto.descripcion?.trim() || undefined,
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
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        throw error;
      }
      return false;
    }
  }

  /** Devuelve los ejemplares físicos de un título desde `GET /catalogo/libros/:id`. */
  async getBookCopies(bookId: string): Promise<EjemplarPublicoDetalleDto[]> {
    const idLimpio = bookId.trim();
    if (!idLimpio) return [];

    try {
      const response = await this.api.invoke(obtenerDetalleLibroCatalogo, { id: idLimpio });
      return response.ejemplares ?? [];
    } catch {
      return [];
    }
  }

  setSearch(query: string): void {
    this.searchTerm.set(query);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setCategory(cat: string | null): void {
    this.selectedCategory.set(cat?.trim() || null);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setTopic(topic: string | null): void {
    this.selectedTopic.set(this.selectedTopic() === topic ? null : topic);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setAvailability(avail: string | null): void {
    this.selectedAvailability.set(avail?.trim() || null);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setAcquisition(adq: CatalogAdquisicionParam | null): void {
    this.selectedAcquisition.set(adq);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setOnlyAvailable(onlyAvailable: boolean): void {
    this.onlyAvailable.set(onlyAvailable);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setFormat(fmt: 'TODOS' | 'FISICO' | 'DIGITAL'): void {
    this.selectedFormat.set(fmt);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setSortBy(sort: CatalogSortOption): void {
    this.sortBy.set(sort);
  }

  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
      void this.loadFromApi();
    }
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.selectedCategory.set(null);
    this.selectedTopic.set(null);
    this.selectedAvailability.set(null);
    this.onlyAvailable.set(false);
    this.selectedFormat.set('TODOS');
    this.selectedAcquisition.set(null);
    this.selectedAisle.set(null);
    this.sortBy.set('relevance');
    this.currentPage.set(1);
    void this.loadFromApi();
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

    return 'No fue posible conectar con el catálogo central de la biblioteca.';
  }
}
