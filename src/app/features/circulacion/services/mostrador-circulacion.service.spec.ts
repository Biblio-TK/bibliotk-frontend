import { signal } from '@angular/core';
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
import type {
  DevolucionOfflinePayload,
  TransaccionOfflineItem,
} from '../../../core/models/offline-queue.model';
import { BookCatalogService } from '../../../core/services/book-catalog.service';
import { ConnectivityObserverService } from '../../../core/services/connectivity-observer.service';
import { OfflineQueueDbService } from '../../../core/services/offline-queue-db.service';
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

  describe('sin conexión al servidor', () => {
    const isOnline = signal(true);
    const verificarSaludInmediata = vi.fn();
    const encolarPrestamo = vi.fn();
    const encolarDevolucion = vi.fn();
    const refrescarEstadoLocal = vi.fn();
    let cola: TransaccionOfflineItem[];

    const errorDeRed = { status: 504, message: 'Gateway Timeout' };

    const prestamoOffline: TransaccionOfflineItem = {
      idTransaccionLocal: '11111111-1111-4111-8111-111111111111',
      tipoOperacion: 'PRESTAMO',
      timestampEventoLocal: '2026-12-08T09:00:00.000Z',
      estado: 'PENDIENTE',
      intentosSincronizacion: 0,
      ultimoError: null,
      prestamoPayload: {
        identificadorUsuario: tokenQr,
        identificadorEjemplar: 'BTK-2026-0001',
        nombreLector: 'Lector pendiente de validación',
        matriculaLector: tokenQr,
        tituloEjemplar: 'Design Patterns',
        codigoInventario: 'BTK-2026-0001',
        diasPrestamo: 14,
      },
    };

    function sinRed(): void {
      isOnline.set(false);
      invoke.mockRejectedValue(errorDeRed);
    }

    beforeEach(() => {
      TestBed.resetTestingModule();
      isOnline.set(true);
      cola = [];
      encolarPrestamo
        .mockReset()
        .mockImplementation((payload: unknown) =>
          Promise.resolve({ ...prestamoOffline, prestamoPayload: payload }),
        );
      encolarDevolucion.mockReset().mockResolvedValue(undefined);
      refrescarEstadoLocal.mockReset().mockResolvedValue(undefined);
      verificarSaludInmediata.mockReset().mockResolvedValue(false);
      TestBed.configureTestingModule({
        providers: [
          { provide: Api, useValue: { invoke } },
          { provide: BookCatalogService, useValue: { loadFromApi } },
          {
            provide: ConnectivityObserverService,
            useValue: { isOnline, verificarSaludInmediata },
          },
          {
            provide: OfflineQueueDbService,
            useValue: {
              obtenerTodos: () => Promise.resolve(cola),
              encolarPrestamo,
              encolarDevolucion,
              refrescarEstadoLocal,
            },
          },
        ],
      });
      service = TestBed.inject(MostradorCirculacionService);
    });

    it('acepta al lector como pendiente de validación usando el identificador escaneado', async () => {
      sinRed();

      const lector = await service.validarLectorMostrador(` ${tokenQr} `);

      expect(lector.pendienteValidacion).toBe(true);
      expect(lector.matriculaOIdentificador).toBe(tokenQr);
      expect(lector.estado).toBe('ACTIVO');
      expect(lector.credencialActiva).toBe(true);
      expect(lector.conMora).toBe(false);
      expect(lector.prestamosVigentes).toEqual([]);
    });

    it('activa el modo offline con el 504 del Service Worker aunque el observer siga en línea', async () => {
      invoke.mockRejectedValue(errorDeRed);

      const lector = await service.validarLectorMostrador('20260001');

      expect(lector.pendienteValidacion).toBe(true);
      expect(verificarSaludInmediata).toHaveBeenCalled();
    });

    it('reutiliza los datos del lector validado en línea durante la sesión', async () => {
      configurarRespuestas({ validacionQr, padron, prestamos });
      const enLinea = await service.validarLectorMostrador(tokenQr);

      sinRed();
      const sinConexion = await service.validarLectorMostrador('202614098');

      expect(sinConexion.pendienteValidacion).toBeFalsy();
      expect(sinConexion.nombreCompleto).toBe(enLinea.nombreCompleto);
      expect(sinConexion.prestamosVigentes.map((p) => p.id)).toEqual(['p1', 'p3']);
    });

    it('con red, un lector inexistente sigue mostrando el error del servidor', async () => {
      invoke.mockRejectedValue({ status: 404, message: 'Usuario no encontrado' });

      await expect(service.validarLectorMostrador('99999999')).rejects.toMatchObject({
        status: 404,
      });
    });

    it('encola el préstamo con el token QR del lector pendiente de validación', async () => {
      sinRed();
      const lector = await service.validarLectorMostrador(tokenQr);

      const despachados = await service.confirmarDespachoPrestamos(
        lector,
        [
          {
            uidCola: 'c1',
            identificadorCaptura: 'BTK-2026-0001',
            codigoInventario: 'BTK-2026-0001',
            titulo: 'Ejemplar físico (BTK-2026-0001)',
            autor: '',
            editorial: '',
            isbn: null,
            signaturaTopografica: '',
            ubicacion: '',
            portadaUrl: '',
            disponibles: 1,
          },
        ],
        14,
      );

      expect(encolarPrestamo).toHaveBeenCalledWith(
        expect.objectContaining({
          identificadorUsuario: tokenQr,
          identificadorEjemplar: 'BTK-2026-0001',
        }),
      );
      expect(despachados[0]?.creadoOffline).toBe(true);
    });

    it('encuentra para devolución los préstamos capturados offline que siguen en la cola', async () => {
      cola = [prestamoOffline];
      sinRed();

      const candidatos = await service.buscarPrestamoActivoParaDevolucion('btk-2026-0001');

      expect(candidatos).toHaveLength(1);
      expect(candidatos[0]?.id).toBe(prestamoOffline.idTransaccionLocal);
      expect(candidatos[0]?.creadoOffline).toBe(true);
      expect(candidatos[0]?.ejemplar.titulo).toBe('Design Patterns');
    });

    it('sin coincidencias, ofrece devolver por código de ejemplar', async () => {
      sinRed();

      const candidatos = await service.buscarPrestamoActivoParaDevolucion('BTK-2026-0099');

      expect(candidatos).toHaveLength(1);
      expect(candidatos[0]?.ejemplar.codigoInventario).toBe('BTK-2026-0099');
      expect(candidatos[0]?.creadoOffline).toBe(true);
    });

    it('no inventa un ejemplar a partir de un nombre de lector', async () => {
      sinRed();

      await expect(service.buscarPrestamoActivoParaDevolucion('María Fernanda')).resolves.toEqual(
        [],
      );
    });

    it('encola la devolución de un préstamo offline por su idTransaccionLocal', async () => {
      cola = [prestamoOffline];
      sinRed();
      const [candidato] = await service.buscarPrestamoActivoParaDevolucion('BTK-2026-0001');

      await service.registrarDevolucion(
        candidato!.id,
        { devueltoConDanos: false, estadoEjemplarDestino: 'DISPONIBLE' },
        candidato,
      );

      const payload = encolarDevolucion.mock.calls[0]?.[0] as DevolucionOfflinePayload;
      expect(payload.prestamoIdTransaccionLocal).toBe(prestamoOffline.idTransaccionLocal);
      expect(payload.prestamoId).toBeUndefined();
    });

    it('encola la devolución por código de ejemplar cuando no se conoce el préstamo', async () => {
      sinRed();
      const [candidato] = await service.buscarPrestamoActivoParaDevolucion('BTK-2026-0099');

      await service.registrarDevolucion(
        candidato!.id,
        { devueltoConDanos: false, estadoEjemplarDestino: 'DISPONIBLE' },
        candidato,
      );

      const payload = encolarDevolucion.mock.calls[0]?.[0] as DevolucionOfflinePayload;
      expect(payload.identificadorEjemplar).toBe('BTK-2026-0099');
      expect(payload.prestamoId).toBeUndefined();
    });

    it('encola la devolución de un préstamo del servidor por su prestamoId', async () => {
      sinRed();

      await service.registrarDevolucion(
        'prestamo-1',
        { devueltoConDanos: false, estadoEjemplarDestino: 'DISPONIBLE' },
        crearPrestamo({ id: 'prestamo-1' }),
      );

      expect(encolarDevolucion).toHaveBeenCalledWith(
        expect.objectContaining({ prestamoId: 'prestamo-1' }),
      );
    });
  });
});
