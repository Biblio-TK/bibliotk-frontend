import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { getBooksInventory } from '../../../core/api/fn/libros/get-books-inventory';
import { listarPrestamos } from '../../../core/api/fn/prestamos/listar-prestamos';
import { obtenerKpisCirculacion } from '../../../core/api/fn/prestamos/obtener-kpis-circulacion';
import { registrarDevolucionPorId } from '../../../core/api/fn/prestamos/registrar-devolucion-por-id';
import { listarUsuarios } from '../../../core/api/fn/usuarios/listar-usuarios';
import { validarTokenQrMostrador } from '../../../core/api/fn/usuarios/validar-token-qr-mostrador';
import type { CredencialQrDto } from '../../../core/api/models/credencial-qr-dto';
import type { InventoryBookItemDto } from '../../../core/api/models/inventory-book-item-dto';
import type { KpisCirculacionDto } from '../../../core/api/models/kpis-circulacion-dto';
import type { PaginatedInventoryResponseDto } from '../../../core/api/models/paginated-inventory-response-dto';
import type { PaginatedPrestamosResponseDto } from '../../../core/api/models/paginated-prestamos-response-dto';
import type { PaginatedUsuariosResponseDto } from '../../../core/api/models/paginated-usuarios-response-dto';
import type { ResultadoDevolucionDto } from '../../../core/api/models/resultado-devolucion-dto';
import type { UsuarioConCredencialDto } from '../../../core/api/models/usuario-con-credencial-dto';
import type { UsuarioPublicoDto } from '../../../core/api/models/usuario-publico-dto';
import type { ValidacionQrMostradorDto } from '../../../core/api/models/validacion-qr-mostrador-dto';
import { BookCatalogService } from '../../../core/services/book-catalog.service';
import { crearPrestamo } from '../../lector/testing/prestamos.fixture';
import { MostradorCirculacionService } from './mostrador-circulacion.service';

describe('MostradorCirculacionService', () => {
  const invoke = vi.fn();
  const loadFromApi = vi.fn();

  const tokenQr = 'a'.repeat(64);
  const credencialQr: CredencialQrDto = {
    estaActiva: true,
    fechaEmision: '2026-11-01T10:00:00.000Z',
    fechaExpiracion: null,
    id: 'c1',
    qrTokenHash: tokenQr,
    updatedAt: '2026-11-01T10:00:00.000Z',
    usuarioId: 'u1',
  };

  const usuarioQr: UsuarioPublicoDto = {
    aceptoTerminos: true,
    fechaConsentimientoDatos: null,
    apellidos: 'González Rojas',
    aprobadoPorId: null,
    carreraOArea: 'Ingeniería de Software',
    createdAt: '2026-11-01T10:00:00.000Z',
    diasPrestamo: 14,
    email: 'mfernanda.gonzalez@universidad.edu.mx',
    estado: 'ACTIVO',
    fechaAprobacion: '2026-11-02T10:00:00.000Z',
    fotografiaUrl: null,
    id: 'u1',
    limiteLibros: 3,
    matriculaOIdentificador: '202614098',
    motivoRechazoOSuspension: null,
    nombre: 'María Fernanda',
    rol: 'LECTOR',
    telefono: null,
    ultimoAcceso: null,
    updatedAt: '2026-11-02T10:00:00.000Z',
  };

  const validacionQr: ValidacionQrMostradorDto = {
    credencialQr,
    usuario: usuarioQr,
    valido: true,
  };

  const padron: PaginatedUsuariosResponseDto = {
    data: [
      {
        ...usuarioQr,
        credencialQr,
        conMora: true,
        montoMora: 45,
      } satisfies UsuarioConCredencialDto,
    ],
    meta: { limit: 20, page: 1, totalItems: 1, totalPages: 1 },
  };

  const prestamos: PaginatedPrestamosResponseDto = {
    items: [
      crearPrestamo({ id: 'p1', estado: 'ACTIVO' }),
      crearPrestamo({
        id: 'p2',
        estado: 'DEVUELTO',
        fechaDevolucionReal: '2026-11-28T18:00:00.000Z',
      }),
      crearPrestamo({ id: 'p3', estado: 'VENCIDO', estatusVigencia: 'VENCIDO' }),
    ],
    meta: {
      hasNextPage: false,
      hasPreviousPage: false,
      limit: 50,
      page: 1,
      totalItems: 3,
      totalPages: 1,
    },
  };

  const kpis: KpisCirculacionDto = {
    devueltosHoy: 1,
    porVencerHoy: 0,
    prestadosHoy: 2,
    prestamosActivos: 2,
    vencidos: 1,
  };

  const resultadoDevolucion: ResultadoDevolucionDto = {
    prestamo: crearPrestamo({
      id: 'prestamo-1',
      estado: 'DEVUELTO',
      devueltoConDanos: true,
    }),
    multasGeneradas: [
      {
        diasRetraso: 0,
        estado: 'PENDIENTE',
        id: 'm1',
        monto: 45,
        motivo: 'DANO_MATERIAL',
      },
    ],
    mensajeResumen: 'Devolución registrada con observaciones físicas.',
  };

  const crearLibro = (cambios: Partial<InventoryBookItemDto> = {}): InventoryBookItemDto => ({
    anioPublicacion: 2019,
    autor: 'Erich Gamma',
    availableCopies: 2,
    categoria: 'Informática',
    categoriaId: 1,
    costoEstimado: null,
    createdAt: '2026-01-10T10:00:00.000Z',
    descripcion: null,
    edicion: null,
    editorial: 'Addison-Wesley',
    extraidoDeApi: false,
    formato: 'FISICO',
    id: 'l1',
    idioma: 'es',
    isbn: '9780201633610',
    loanedCopies: 0,
    numeroPaginas: 395,
    portadaUrl: '',
    registradoPorId: null,
    subtitulo: null,
    titulo: 'Design Patterns',
    totalCopies: 2,
    unavailableCopies: 0,
    updatedAt: '2026-01-10T10:00:00.000Z',
    urlRecursoDigital: null,
    ...cambios,
  });

  const inventario = (libros: InventoryBookItemDto[]): PaginatedInventoryResponseDto => ({
    data: libros,
    meta: { limit: 20, page: 1, totalItems: libros.length, totalPages: 1 },
  });

  interface RespuestasApi {
    validacionQr?: ValidacionQrMostradorDto;
    padron?: PaginatedUsuariosResponseDto;
    prestamos?: PaginatedPrestamosResponseDto;
    inventario?: PaginatedInventoryResponseDto;
    kpis?: KpisCirculacionDto;
    devolucion?: ResultadoDevolucionDto;
  }

  function configurarRespuestas(respuestas: RespuestasApi = {}): void {
    invoke.mockImplementation((fn: unknown) => {
      if (fn === validarTokenQrMostrador) {
        return Promise.resolve(respuestas.validacionQr);
      }
      if (fn === listarUsuarios) {
        return Promise.resolve(respuestas.padron);
      }
      if (fn === listarPrestamos) {
        return Promise.resolve(respuestas.prestamos);
      }
      if (fn === getBooksInventory) {
        return Promise.resolve(respuestas.inventario);
      }
      if (fn === obtenerKpisCirculacion) {
        return Promise.resolve(respuestas.kpis);
      }
      if (fn === registrarDevolucionPorId) {
        return Promise.resolve(respuestas.devolucion);
      }
      return Promise.reject(new Error('Función de API no simulada en esta prueba.'));
    });
  }

  let service: MostradorCirculacionService;

  beforeEach(() => {
    invoke.mockReset();
    loadFromApi.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: BookCatalogService, useValue: { loadFromApi } },
      ],
    });
    service = TestBed.inject(MostradorCirculacionService);
  });

  it('debe crearse correctamente', () => {
    expect(service).toBeTruthy();
  });

  it('valida un token QR hexadecimal de forma directa y calcula los préstamos vigentes', async () => {
    configurarRespuestas({ validacionQr, padron, prestamos, kpis });

    const lector = await service.validarLectorMostrador(`  ${tokenQr}  `);

    expect(invoke).toHaveBeenNthCalledWith(1, validarTokenQrMostrador, {
      token: tokenQr,
    });
    expect(invoke).toHaveBeenCalledWith(listarUsuarios, {
      page: 1,
      limit: 20,
      search: '202614098',
    });
    expect(invoke).toHaveBeenCalledWith(listarPrestamos, {
      page: 1,
      limit: 50,
      usuarioId: 'u1',
    });
    expect(lector.prestamosVigentes.map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(lector.historialDevueltos.map((p) => p.id)).toEqual(['p2']);
    expect(lector.conMora).toBe(true);
    expect(lector.montoMora).toBe(45);
    expect(lector.credencialActiva).toBe(true);
    expect(lector.iniciales).toBe('MF');
  });

  it('no permite encolar un título sin ejemplares disponibles', async () => {
    configurarRespuestas({
      inventario: inventario([crearLibro({ availableCopies: 0 })]),
    });

    await expect(service.resolverEjemplarParaCola('9780201633610')).rejects.toThrow(
      'no tiene ejemplares disponibles',
    );
  });

  it('registra la devolución con evaluación física y notas de daño formateadas', async () => {
    configurarRespuestas({ devolucion: resultadoDevolucion, prestamos, kpis });

    const resultado = await service.registrarDevolucion('prestamo-1', {
      devueltoConDanos: true,
      estadoEjemplarDestino: 'EN_REPARACION',
      notasDevolucion: 'Lomo roto y páginas desprendidas',
      montoMultaDano: 45,
    });

    expect(invoke).toHaveBeenNthCalledWith(1, registrarDevolucionPorId, {
      id: 'prestamo-1',
      body: {
        devueltoConDanos: true,
        estadoEjemplarDestino: 'EN_REPARACION',
        notasDevolucion: 'Lomo roto y páginas desprendidas [Multa: $45.00 MXN]',
        montoMultaDano: 45,
      },
    });
    expect(resultado.prestamo.id).toBe('prestamo-1');
    expect(resultado.multasGeneradas).toHaveLength(1);
    expect(resultado.multasGeneradas[0]?.monto).toBe(45);
  });
});
