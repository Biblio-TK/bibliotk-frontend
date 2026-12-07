import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { buscarLibrosCatalogo } from '../../../core/api/fn/catalogo/buscar-libros-catalogo';
import { listarCategoriasCatalogo } from '../../../core/api/fn/catalogo/listar-categorias-catalogo';
import { obtenerDetalleLibroCatalogo } from '../../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { obtenerRecomendacionesPorLector } from '../../../core/api/fn/catalogo/obtener-recomendaciones-por-lector';
import { obtenerRecomendacionesPorLibro } from '../../../core/api/fn/catalogo/obtener-recomendaciones-por-libro';
import { crearFicha, crearTarjeta } from '../testing/catalogo.fixture';
import { CatalogoPublicoService, aLibroCatalogo } from './catalogo-publico.service';

const pagina = (items = [crearTarjeta()]) => ({
  items,
  meta: {
    page: 1,
    limit: 12,
    totalItems: items.length,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
});

describe('CatalogoPublicoService', () => {
  const invoke = vi.fn();
  const ultimaBusqueda = (): unknown => {
    const [fn, params] = invoke.mock.calls.at(-1) ?? [];
    expect((fn as { PATH?: string } | undefined)?.PATH).toBe(buscarLibrosCatalogo.PATH);
    return params;
  };
  let service: CatalogoPublicoService;

  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue(pagina());
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
    service = TestBed.inject(CatalogoPublicoService);
  });

  it('busca con los filtros exactos y omite los vacíos', async () => {
    await service.cargar();
    expect(ultimaBusqueda()).toEqual({
      page: 1,
      limit: 12,
      orden: 'RELEVANCIA',
    });

    service.busqueda.set('  gamma ');
    service.categoriaId.set(5);
    service.formato.set('FISICO');
    service.disponibilidad.set('PRESTAMO_EN_SALA');
    service.orden.set('TITULO_ASC');
    service.pagina.set(2);
    await service.cargar();

    expect(ultimaBusqueda()).toEqual({
      page: 2,
      limit: 12,
      orden: 'TITULO_ASC',
      busqueda: 'gamma',
      categoriaId: 5,
      formato: 'FISICO',
      disponibilidad: 'PRESTAMO_EN_SALA',
    });
  });

  it('expone los libros como tarjetas', async () => {
    await service.cargar();

    expect(service.libros()[0]).toEqual(
      expect.objectContaining({
        id: 'l1',
        titulo: 'Design Patterns',
        autor: 'Erich Gamma, Richard Helm',
        categoria: 'Tecnología',
        availableCopies: 2,
        totalCopies: 3,
        ubicacionPasillo: 'A-02',
        ubicacionEstante: '04',
        etiquetaDisponibilidad: 'DISPONIBLE_AHORA',
      }),
    );
    expect(service.meta()?.totalItems).toBe(1);
  });

  it('descarta una respuesta vieja', async () => {
    let responder: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)));
    const vieja = service.cargar();
    invoke.mockResolvedValueOnce(pagina([crearTarjeta({ id: 'nuevo', titulo: 'Nuevo' })]));
    await service.cargar();

    responder(pagina([crearTarjeta({ id: 'viejo' })]));
    await vieja;

    expect(service.libros().map((libro) => libro.id)).toEqual(['nuevo']);
  });

  it('muestra el error del backend', async () => {
    invoke.mockRejectedValueOnce({ status: 500, error: { message: 'Catálogo no disponible.' } });

    await service.cargar();

    expect(service.error()).toBe('Catálogo no disponible.');
    expect(service.cargando()).toBe(false);
  });

  it('no inventa ubicación si no hay ejemplares disponibles', () => {
    const libro = aLibroCatalogo(crearTarjeta({ ubicacionesDisponibles: [] }));

    expect(libro.ubicacionPasillo).toBeNull();
    expect(libro.ubicacionEstante).toBeNull();
  });

  it('carga categorías, ficha y recomendaciones de los endpoints públicos', async () => {
    invoke.mockResolvedValueOnce([
      { id: 5, nombre: 'Tecnología', descripcion: null, totalLibros: 1 },
    ]);
    await service.cargarCategorias();
    expect(invoke).toHaveBeenLastCalledWith(listarCategoriasCatalogo, {});
    expect(service.categorias()).toHaveLength(1);

    invoke.mockResolvedValueOnce(crearFicha());
    await expect(service.detalle('l1')).resolves.toEqual(expect.objectContaining({ id: 'l1' }));
    expect(invoke).toHaveBeenLastCalledWith(obtenerDetalleLibroCatalogo, { id: 'l1' });

    invoke.mockResolvedValueOnce([
      { ...crearTarjeta({ id: 'l2' }), motivoRecomendacion: 'MISMO_AUTOR' },
    ]);
    const porLibro = await service.recomendacionesLibro('l1');
    expect(invoke).toHaveBeenLastCalledWith(obtenerRecomendacionesPorLibro, { id: 'l1', limit: 6 });
    expect(porLibro[0]).toEqual(expect.objectContaining({ id: 'l2', motivo: 'Del mismo autor' }));

    invoke.mockResolvedValueOnce([
      { ...crearTarjeta({ id: 'l3' }), motivoRecomendacion: 'DESTACADO_CATALOGO' },
    ]);
    const paraTi = await service.recomendacionesLector('u1');
    expect(invoke).toHaveBeenLastCalledWith(obtenerRecomendacionesPorLector, {
      usuarioId: 'u1',
      limit: 6,
    });
    expect(paraTi[0].motivo).toBe('Destacado del catálogo');
  });
});

describe('CatalogoPublicoService: peticiones en vuelo', () => {
  let service: CatalogoPublicoService;
  let http: HttpTestingController;
  const esBusqueda = (req: { url: string }): boolean => req.url.endsWith(buscarLibrosCatalogo.PATH);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CatalogoPublicoService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('una búsqueda nueva aborta la petición HTTP anterior', async () => {
    service.busqueda.set('gam');
    const vieja = service.cargar();
    const primera = http.expectOne(esBusqueda);

    service.busqueda.set('gamma');
    const nueva = service.cargar();
    const segunda = http.expectOne(esBusqueda);

    expect(primera.cancelled).toBe(true);
    expect(segunda.request.params.get('busqueda')).toBe('gamma');
    segunda.flush(pagina([crearTarjeta({ id: 'nuevo' })]));
    await Promise.all([vieja, nueva]);

    expect(service.libros().map((libro) => libro.id)).toEqual(['nuevo']);
    expect(service.error()).toBeNull();
    expect(service.cargando()).toBe(false);
  });

  it('cancelar sin búsqueda nueva no muestra error', async () => {
    const carga = service.cargar();
    const peticion = http.expectOne(esBusqueda);

    service.cancelarPeticionEnVuelo();
    await carga;

    expect(peticion.cancelled).toBe(true);
    expect(service.error()).toBeNull();
    expect(service.cargando()).toBe(false);
  });
});
