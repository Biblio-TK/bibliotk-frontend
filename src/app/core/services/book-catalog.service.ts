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
        const ubicacionesGuardadas = this.cargarUbicacionesLocales();
        const mapped: BookExtendedItem[] = response.data.map((item) => {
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

  async getBookById(id: string): Promise<BookExtendedItem | null> {
    const idLimpio = id.trim();
    if (!idLimpio) return null;

    const existente = this.books().find((b) => b.id === idLimpio);
    if (existente) return existente;

    await this.loadFromApi();
    return this.books().find((b) => b.id === idLimpio) ?? null;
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
