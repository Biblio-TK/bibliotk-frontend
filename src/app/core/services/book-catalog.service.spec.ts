import { TestBed } from '@angular/core/testing';
import { Api } from '../api/api';
import { createBookInventoryBatch } from '../api/fn/libros/create-book-inventory-batch';
import { getBooksInventory } from '../api/fn/libros/get-books-inventory';
import type { InventoryBookItemDto } from '../api/models/inventory-book-item-dto';
import { BookCatalogService } from './book-catalog.service';

const libro = (cambios: Partial<InventoryBookItemDto> = {}): InventoryBookItemDto => ({
  anioPublicacion: 2008,
  autor: 'Robert C. Martin',
  availableCopies: 1,
  categoria: 'Ingeniería de Software',
  categoriaId: 1,
  costoEstimado: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  descripcion: null,
  edicion: null,
  editorial: 'Prentice Hall',
  extraidoDeApi: false,
  formato: 'FISICO',
  id: 'b1',
  idioma: null,
  isbn: '9780132350884',
  loanedCopies: 0,
  numeroPaginas: null,
  portadaUrl: '',
  registradoPorId: null,
  subtitulo: null,
  titulo: 'Clean Code',
  totalCopies: 1,
  unavailableCopies: 0,
  updatedAt: '2026-01-01T00:00:00.000Z',
  urlRecursoDigital: null,
  ...cambios,
});

describe('BookCatalogService: sin datos inventados', () => {
  const invoke = vi.fn();
  const almacen = { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() };

  beforeEach(() => {
    vi.stubGlobal('localStorage', almacen);
    almacen.setItem.mockClear();
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) =>
      fn === createBookInventoryBatch
        ? Promise.resolve({
            book: libro({ id: 'nuevo', titulo: 'Nuevo' }),
            copies: [{ id: 'c1', estado: 'DISPONIBLE' }],
          })
        : Promise.resolve({ data: [libro()], meta: { totalItems: 1 } }),
    );
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('no inventa pasillo, estante, nivel, Dewey ni sinopsis para el inventario', async () => {
    const service = TestBed.inject(BookCatalogService);
    await service.loadFromApi();

    const [item] = service.books();
    expect(item.ubicacionPasillo).toBeUndefined();
    expect(item.ubicacionEstante).toBeUndefined();
    expect(item.ubicacionNivel).toBeUndefined();
    expect(item.dewey).toBeUndefined();
    expect(item.salaBiblioteca).toBeUndefined();
    expect(item.sinopsis).toBeUndefined();
  });

  it('usa la ubicación capturada al dar de alta y no la guarda en el navegador', async () => {
    const service = TestBed.inject(BookCatalogService);
    await service.registerBookInventory({
      titulo: 'Nuevo',
      pasillo: 'C-01',
      estante: '03',
      nivelRepisa: '',
      signaturaTopografica: '',
    } as never);

    const nuevo = service.books().find((item) => item.id === 'nuevo');
    expect(nuevo?.ubicacionPasillo).toBe('C-01');
    expect(nuevo?.ubicacionEstante).toBe('03');
    expect(nuevo?.ubicacionNivel).toBeUndefined();
    expect(nuevo?.dewey).toBeUndefined();
    expect(almacen.setItem).not.toHaveBeenCalled();
  });

  it('envía categoria, estado (incluyendo SOLO_SALA y EN_REPARACION) y adquisicion a GET /libros/inventario, ordena y limpia filtros', async () => {
    invoke.mockImplementation((fn: unknown) =>
      fn === getBooksInventory
        ? Promise.resolve({
            data: [
              libro({ id: 'b1', titulo: 'Zebra', anioPublicacion: 2015, availableCopies: 1 }),
              libro({ id: 'b2', titulo: 'Alpha', anioPublicacion: 2024, availableCopies: 4 }),
            ],
            meta: { totalItems: 2 },
          })
        : Promise.resolve({ data: [], meta: { totalItems: 0 } }),
    );

    const service = TestBed.inject(BookCatalogService);
    await Promise.resolve();
    invoke.mockClear();

    service.setCategory('Ingeniería de Software');
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({
        page: 1,
        categoria: 'Ingeniería de Software',
      }),
    );

    service.setAvailability('SOLO_SALA');
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({
        estado: 'SOLO_SALA',
      }),
    );

    service.setAvailability('EN_REPARACION');
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({
        estado: 'EN_REPARACION',
      }),
    );

    service.setAcquisition('DONACION');
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({
        adquisicion: 'DONACION',
      }),
    );

    service.setSortBy('title');
    expect(service.filteredBooks().map((b) => b.titulo)).toEqual(['Alpha', 'Zebra']);

    service.setSortBy('year');
    expect(service.filteredBooks().map((b) => b.anioPublicacion)).toEqual([2024, 2015]);

    service.setSortBy('availability');
    expect(service.filteredBooks().map((b) => b.availableCopies)).toEqual([4, 1]);

    service.clearFilters();
    expect(service.selectedCategory()).toBeNull();
    expect(service.selectedAvailability()).toBeNull();
    expect(service.selectedAcquisition()).toBeNull();
    expect(service.sortBy()).toBe('relevance');
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({
        page: 1,
        search: undefined,
        categoria: undefined,
        estado: undefined,
        adquisicion: undefined,
      }),
    );
  });
});
