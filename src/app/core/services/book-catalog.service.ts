import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../api/api';
import { obtenerDetalleLibroCatalogo } from '../api/fn/catalogo/obtener-detalle-libro-catalogo';
import { createBookInventoryBatch } from '../api/fn/libros/create-book-inventory-batch';
import { getBooksInventory } from '../api/fn/libros/get-books-inventory';
import { lookupBookByIsbn } from '../api/fn/libros/lookup-book-by-isbn';
import { updateBookCopyStatus } from '../api/fn/libros/update-book-copy-status';
import { CreateBookInventoryDto } from '../api/models/create-book-inventory-dto';
import { CreatedBookBatchResponseDto } from '../api/models/created-book-batch-response-dto';
import { EjemplarPublicoDetalleDto } from '../api/models/ejemplar-publico-detalle-dto';
import { InventoryBookItemDto } from '../api/models/inventory-book-item-dto';
import { IsbnLookupResponseDto } from '../api/models/isbn-lookup-response-dto';
import { UpdateCopyStatusDto } from '../api/models/update-copy-status-dto';
import { OFFICIAL_BOOK_COVER_PLACEHOLDER } from '../../shared/directives/book-cover-fallback.directive';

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

interface UbicacionGuardadaLibro {
  salaBiblioteca: string;
  ubicacionPasillo: string;
  ubicacionEstante: string;
  ubicacionNivel: string;
  dewey: string;
}

const CLAVE_STORAGE_UBICACIONES = 'bibliotk_ubicaciones_libros_v1';

export type CatalogSortOption = 'relevance' | 'year' | 'title' | 'availability';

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
    estado?: 'DISPONIBLE' | 'PRESTADO' | undefined;
    formato?: 'FISICO' | 'DIGITAL' | undefined;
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

  private resolverEstadoParam(): 'DISPONIBLE' | 'PRESTADO' | undefined {
    if (this.onlyAvailable()) {
      return 'DISPONIBLE';
    }

    const avail = this.selectedAvailability();
    if (avail === 'DISPONIBLE') {
      return 'DISPONIBLE';
    }
    if (avail === 'PRESTAMO') {
      return 'PRESTADO';
    }

    return undefined;
  }

  private resolverFormatoParam(): 'FISICO' | 'DIGITAL' | undefined {
    const formato = this.selectedFormat();
    return formato === 'TODOS' ? undefined : formato;
  }

  private mapBooks(items: InventoryBookItemDto[]): BookExtendedItem[] {
    const ubicacionesGuardadas = this.cargarUbicacionesLocales();
    return items.map((item) => {
      const ubicacion = this.resolverUbicacionTopografica(item, ubicacionesGuardadas);
      return {
        ...item,
        portadaUrl: item.portadaUrl || DEFAULT_COVER,
        dewey: ubicacion.dewey,
        salaBiblioteca: ubicacion.salaBiblioteca,
        ubicacionPasillo: ubicacion.ubicacionPasillo,
        ubicacionEstante: ubicacion.ubicacionEstante,
        ubicacionNivel: ubicacion.ubicacionNivel,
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
        sinopsis:
          item.descripcion?.trim() ||
          `Obra catalogada dentro de ${item.categoria ?? 'acervo general'}. Disponible para consulta académica en biblioteca.`,
      };
    });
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

      const ubicacionRegistrada: UbicacionGuardadaLibro = {
        salaBiblioteca: this.inferirSalaPorCategoria(response.book.categoria ?? dto.categoria),
        ubicacionPasillo: dto.pasillo,
        ubicacionEstante: dto.estante,
        ubicacionNivel: dto.nivelRepisa || 'Nivel 2',
        dewey:
          dto.signaturaTopografica || (dto.isbn ? `005.${dto.isbn.slice(-2)} LIB` : '000.00 GEN'),
      };
      this.guardarUbicacionLocal(response.book.id, ubicacionRegistrada);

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
        dewey: ubicacionRegistrada.dewey,
        salaBiblioteca: ubicacionRegistrada.salaBiblioteca,
        ubicacionPasillo: ubicacionRegistrada.ubicacionPasillo,
        ubicacionEstante: ubicacionRegistrada.ubicacionEstante,
        ubicacionNivel: ubicacionRegistrada.ubicacionNivel,
        rating: 5.0,
        reviewCount: 0,
        estadoEtiqueta: 'DISPONIBLE',
        sinopsis:
          dto.descripcion ||
          dto.observacionesCondicion ||
          'Nuevo material dado de alta en inventario.',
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
    this.selectedCategory.set(cat === null ? null : this.selectedCategory() === cat ? null : cat);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setTopic(topic: string | null): void {
    this.selectedTopic.set(this.selectedTopic() === topic ? null : topic);
    this.currentPage.set(1);
    void this.loadFromApi();
  }

  setAvailability(avail: string | null): void {
    this.selectedAvailability.set(this.selectedAvailability() === avail ? null : avail);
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

  async getBookById(id: string): Promise<BookExtendedItem | null> {
    const idLimpio = id.trim();
    if (!idLimpio) return null;

    const existente = this.books().find((b) => b.id === idLimpio);
    if (existente) return existente;

    const resultados = await this.loadFromApi({
      page: 1,
      limit: 100,
      search: '',
      categoria: null,
      estado: undefined,
      formato: undefined,
      silent: true,
    });
    return resultados.find((b) => b.id === idLimpio) ?? null;
  }

  getRecommendationsForBook(
    book: BookExtendedItem,
    limit = 6,
  ): { book: BookExtendedItem; reason: string }[] {
    const autorBase = book.autor.trim().toLowerCase();
    const categoriaBase = (book.categoria ?? '').trim().toLowerCase();
    const editorialBase = (book.editorial ?? '').trim().toLowerCase();
    const palabrasTitulo = new Set(
      book.titulo
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 3),
    );

    const candidatos = this.books()
      .filter((item) => item.id !== book.id)
      .map((item) => {
        let score = 0;
        let reason = 'Sugerencia del acervo';

        const autorItem = item.autor.trim().toLowerCase();
        const categoriaItem = (item.categoria ?? '').trim().toLowerCase();
        const editorialItem = (item.editorial ?? '').trim().toLowerCase();

        const mismoAutor =
          autorBase.length > 0 &&
          (autorItem === autorBase ||
            autorItem.includes(autorBase) ||
            autorBase.includes(autorItem));
        const mismaCategoria = categoriaBase.length > 0 && categoriaItem === categoriaBase;

        if (mismoAutor) {
          score += 100;
          reason = 'Mismo autor';
        }
        if (mismaCategoria) {
          score += 60;
          if (!mismoAutor) {
            reason = item.categoria ? `Misma categoría · ${item.categoria}` : 'Misma categoría';
          } else {
            reason = 'Mismo autor y categoría';
          }
        }
        if (editorialBase.length > 0 && editorialItem === editorialBase) {
          score += 15;
          if (score === 15) {
            reason = `Editorial ${item.editorial}`;
          }
        }

        const coincidenciasTitulo = item.titulo
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length > 3 && palabrasTitulo.has(w)).length;
        if (coincidenciasTitulo > 0) {
          score += coincidenciasTitulo * 10;
          if (reason === 'Sugerencia del acervo') {
            reason = 'Temática relacionada';
          }
        }

        if (item.availableCopies > 0) {
          score += 5;
        }

        return { book: item, reason, score };
      })
      .sort((a, b) => b.score - a.score || b.book.availableCopies - a.book.availableCopies);

    return candidatos.slice(0, limit).map(({ book: item, reason }) => ({ book: item, reason }));
  }

  private resolverUbicacionTopografica(
    item: InventoryBookItemDto,
    guardadas: Record<string, UbicacionGuardadaLibro>,
  ): UbicacionGuardadaLibro {
    const exacta = guardadas[item.id];
    if (exacta) return exacta;

    const cat = (item.categoria ?? '').toLowerCase();
    let pasillo = 'Pasillo A-01';
    let estantePrefijo = 'Estante 01';
    let deweyBase = '000.0';

    if (cat.includes('software') || cat.includes('tecnolog') || cat.includes('comput')) {
      pasillo = 'Pasillo A-02';
      estantePrefijo = 'Estante 04';
      deweyBase = '005.1';
    } else if (cat.includes('literatura') || cat.includes('novela') || cat.includes('ensayo')) {
      pasillo = 'Pasillo B-01';
      estantePrefijo = 'Estante 02';
      deweyBase = '863.6';
    } else if (cat.includes('ciencia') || cat.includes('física') || cat.includes('matem')) {
      pasillo = 'Pasillo C-01';
      estantePrefijo = 'Estante 03';
      deweyBase = '530.1';
    } else if (cat.includes('historia') || cat.includes('social')) {
      pasillo = 'Pasillo D-02';
      estantePrefijo = 'Estante 05';
      deweyBase = '972.0';
    }

    const cutter = (item.autor || 'LIB')
      .replace(/[^a-zA-Z]/g, '')
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, 'X');
    const anio = item.anioPublicacion ?? 2024;
    const nivelNumero = (item.titulo.length % 4) + 1;

    return {
      salaBiblioteca: this.inferirSalaPorCategoria(item.categoria),
      ubicacionPasillo: pasillo,
      ubicacionEstante: estantePrefijo,
      ubicacionNivel: `Nivel ${nivelNumero}`,
      dewey: `${deweyBase} ${cutter} ${anio}`,
    };
  }

  private inferirSalaPorCategoria(categoria: string | null | undefined): string {
    const cat = (categoria ?? '').toLowerCase();
    if (cat.includes('software') || cat.includes('tecnolog') || cat.includes('comput')) {
      return 'Planta Baja · Sala de Ciencias e Ingeniería';
    }
    if (cat.includes('literatura') || cat.includes('ensayo')) {
      return 'Planta Alta · Sala de Humanidades y Letras';
    }
    if (cat.includes('ciencia') || cat.includes('física') || cat.includes('matem')) {
      return 'Planta Baja · Sala de Ciencias Exactas';
    }
    if (cat.includes('historia')) {
      return 'Planta Alta · Sala de Historia y Acervo Regional';
    }
    return 'Planta Baja · Sala General de Consulta';
  }

  private cargarUbicacionesLocales(): Record<string, UbicacionGuardadaLibro> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const crudo = localStorage.getItem(CLAVE_STORAGE_UBICACIONES);
      if (!crudo) return {};
      const parseado: unknown = JSON.parse(crudo);
      if (parseado && typeof parseado === 'object') {
        return parseado as Record<string, UbicacionGuardadaLibro>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private guardarUbicacionLocal(libroId: string, ubicacion: UbicacionGuardadaLibro): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const actual = this.cargarUbicacionesLocales();
      actual[libroId] = ubicacion;
      localStorage.setItem(CLAVE_STORAGE_UBICACIONES, JSON.stringify(actual));
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.selectedCategory.set(null);
    this.selectedTopic.set(null);
    this.selectedAvailability.set(null);
    this.onlyAvailable.set(false);
    this.selectedFormat.set('TODOS');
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
