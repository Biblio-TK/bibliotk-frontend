import { TestBed } from '@angular/core/testing';
import { Api } from '../../core/api/api';
import { crearSolicitudAutoprestamo } from '../../core/api/fn/autoprestamo/crear-solicitud-autoprestamo';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { previsualizarEjemplarPrestamo } from '../../core/api/fn/prestamos/previsualizar-ejemplar-prestamo';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import { obtenerMiCredencial } from '../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../core/api/models/mi-credencial-digital-response-dto';
import { AutoprestamoService } from './autoprestamo.service';
import { crearEjemplarSolicitud, crearSolicitud, FOLIO } from './testing/solicitud.fixture';
import {
  CODIGO_INEXISTENTE,
  CODIGO_PRESTADO,
  ISBN_ALGORITMOS,
  responderVistaPrevia,
} from './testing/vista-previa.fixture';

function credencial(
  cambios: Partial<MiCredencialDigitalResponseDto['estadoCirculacion']> = {},
  activa = true,
): MiCredencialDigitalResponseDto {
  return {
    usuario: {
      apellidos: 'Morales',
      carreraOArea: 'Computación',
      diasPrestamo: 14,
      email: 'a@ejemplo.test',
      estado: 'ACTIVO',
      fotografiaUrl: null,
      id: 'u1',
      limiteLibros: 5,
      matriculaOIdentificador: '20210482',
      nombre: 'Alejandro',
    },
    credencialQr: {
      estaActiva: activa,
      fechaEmision: '2026-11-01T00:00:00.000Z',
      fechaExpiracion: null,
      id: 'c1',
      qrTokenHash: 'token',
    },
    estadoCirculacion: {
      cupoMaximo: 5,
      ejemplaresEnPosesion: [],
      espaciosDisponibles: 3,
      montoMultasTotal: 0,
      prestamosActivos: 2,
      tieneMultasPendientes: false,
      ...cambios,
    },
  };
}

describe('AutoprestamoService', () => {
  const invoke = vi.fn();
  let service: AutoprestamoService;
  let expediente = credencial();

  const llamadasA = (fn: unknown): unknown[][] =>
    invoke.mock.calls.filter(([llamada]) => llamada === fn);

  beforeEach(async () => {
    expediente = credencial();
    invoke.mockReset();
    invoke.mockImplementation(
      (fn: unknown, params?: { body?: { ejemplares: string[] }; codigo?: string }) => {
        if (fn === obtenerMiCredencial) {
          return Promise.resolve(expediente);
        }
        if (fn === previsualizarEjemplarPrestamo) {
          return responderVistaPrevia(params?.codigo ?? '');
        }
        if (fn === crearSolicitudAutoprestamo) {
          const codigos = params?.body?.ejemplares ?? [];
          if (codigos.includes('BTK-2026-ROTO')) {
            return Promise.reject({
              status: 409,
              error: { message: 'El ejemplar BTK-2026-ROTO no está disponible.' },
            });
          }
          return Promise.resolve(
            crearSolicitud({
              ejemplares: codigos.map((codigo, i) =>
                crearEjemplarSolicitud({ id: `det-${i}`, codigoInventario: codigo }),
              ),
            }),
          );
        }
        return Promise.reject(new Error('inesperado'));
      },
    );
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
    service = TestBed.inject(AutoprestamoService);
    await service.iniciar();
  });

  it('muestra el cupo y habilita a un lector sin bloqueos', () => {
    expect(service.elegibilidad()).toEqual({
      habilitado: true,
      motivo: null,
      enUso: 2,
      maximo: 5,
      disponibles: 3,
    });
  });

  it.each([
    [credencial({ tieneMultasPendientes: true, montoMultasTotal: 60 }), 'adeudo'],
    [
      credencial({
        ejemplaresEnPosesion: [
          {
            id: 'x',
            titulo: 'T',
            autor: 'A',
            diasRestantes: -2,
            fechaLimite: '2026-11-01T00:00:00.000Z',
            fechaPrestamo: '2026-10-01T00:00:00.000Z',
            urgencia: 'VENCIDO',
          },
        ],
      }),
      'vencidos',
    ],
    [credencial({ espaciosDisponibles: 0, prestamosActivos: 5 }), 'cupo'],
    [credencial({}, false), 'credencial'],
  ])('bloquea con el motivo correcto (%#)', async (caso, palabra) => {
    expediente = caso;
    await service.iniciar();

    expect(service.elegibilidad()?.habilitado).toBe(false);
    expect(service.elegibilidad()?.motivo).toContain(palabra);
  });

  it('agrega por ISBN con la vista previa verificada sin usar endpoints de personal', async () => {
    await service.agregar(' 978-0262033848 ');

    expect(llamadasA(previsualizarEjemplarPrestamo)).toEqual([
      [previsualizarEjemplarPrestamo, { codigo: ISBN_ALGORITMOS }],
    ]);
    expect(llamadasA(getBooksInventory)).toHaveLength(0);
    expect(service.bandeja()).toEqual([
      {
        identificador: 'BTK-2026-000',
        titulo: 'Introducción a los Algoritmos',
        autor: 'Thomas H. Cormen, Charles E. Leiserson',
        signatura: '005.13 COR',
        ubicacion: 'A-02 · 04',
        portadaUrl: 'https://covers.example.test/algoritmos.jpg',
        libroId: 'l1',
      },
    ]);
  });

  it('pide escanear el código BTK si el mismo ISBN vuelve a dar un ejemplar de la bandeja', async () => {
    await service.agregar(ISBN_ALGORITMOS);

    await expect(service.agregar(ISBN_ALGORITMOS)).rejects.toThrow('escanea su código BTK');
    expect(service.bandeja()).toHaveLength(1);
  });

  it('agrega un código de ejemplar con su ficha real consultada al servidor', async () => {
    await service.agregar('btk-2026-777');

    expect(llamadasA(previsualizarEjemplarPrestamo)).toEqual([
      [previsualizarEjemplarPrestamo, { codigo: 'BTK-2026-777' }],
    ]);
    expect(service.bandeja()[0]).toEqual(
      expect.objectContaining({
        identificador: 'BTK-2026-777',
        titulo: 'Introducción a los Algoritmos',
        portadaUrl: 'https://covers.example.test/algoritmos.jpg',
      }),
    );
  });

  it('rechaza de inmediato un código inexistente', async () => {
    await expect(service.agregar(CODIGO_INEXISTENTE)).rejects.toThrow('No se encontró');
    expect(service.bandeja()).toEqual([]);
  });

  it('rechaza de inmediato un ejemplar no disponible con el motivo del servidor', async () => {
    await expect(service.agregar(CODIGO_PRESTADO)).rejects.toThrow('actualmente prestado');
    expect(service.bandeja()).toEqual([]);
  });

  it('usa un mensaje propio si el servidor no explica el error', async () => {
    invoke.mockImplementationOnce(() => Promise.reject({ status: 500 }));

    await expect(service.agregar('BTK-2026-777')).rejects.toThrow(
      'No fue posible consultar el libro',
    );
  });

  it('no repite un ejemplar ni excede el cupo', async () => {
    await service.agregar('BTK-2026-777');
    await expect(service.agregar('btk-2026-777')).rejects.toThrow('ya está en tu bandeja');

    await service.agregar('BTK-2026-778');
    await service.agregar('BTK-2026-779');
    await expect(service.agregar('BTK-2026-780')).rejects.toThrow('cupo');
  });

  it('no agrega si el lector está bloqueado', async () => {
    expediente = credencial({ tieneMultasPendientes: true, montoMultasTotal: 10 });
    await service.iniciar();

    await expect(service.agregar('BTK-2026-777')).rejects.toThrow('adeudo');
  });

  it('quita un libro de la bandeja', async () => {
    await service.agregar('BTK-2026-777');
    service.quitar('BTK-2026-777');

    expect(service.bandeja()).toEqual([]);
  });

  it('genera una solicitud pendiente con todos los libros sin registrar préstamos', async () => {
    await service.agregar('BTK-2026-777');
    await service.agregar('9780262033848');

    const ticket = await service.confirmar();

    expect(llamadasA(crearSolicitudAutoprestamo).map(([, params]) => params)).toEqual([
      { body: { ejemplares: ['BTK-2026-777', 'BTK-2026-000'] } },
    ]);
    expect(llamadasA(registrarPrestamo)).toHaveLength(0);
    expect(ticket).toEqual(
      expect.objectContaining({
        folio: FOLIO,
        emitido: '2026-12-07T17:00:00.000Z',
        expiraEn: '2026-12-07T17:30:00.000Z',
      }),
    );
    expect(ticket?.ejemplares.map((e) => e.codigoInventario)).toEqual([
      'BTK-2026-777',
      'BTK-2026-000',
    ]);
    expect(service.bandeja()).toEqual([]);
  });

  it('actualiza el cupo tras confirmar', async () => {
    await service.agregar('BTK-2026-777');
    expediente = credencial({ prestamosActivos: 3, espaciosDisponibles: 2 });

    await service.confirmar();

    expect(service.elegibilidad()?.enUso).toBe(3);
    expect(service.elegibilidad()?.disponibles).toBe(2);
  });

  it('mantiene la confirmación bloqueada hasta terminar de actualizar', async () => {
    await service.agregar('BTK-2026-777');
    let liberar: (valor: unknown) => void = () => undefined;
    const base = invoke.getMockImplementation();
    let llamadasCredencial = 0;
    invoke.mockImplementation((fn: unknown, params?: unknown) => {
      if (fn === obtenerMiCredencial && ++llamadasCredencial === 1) {
        return new Promise((resolve) => (liberar = () => resolve(expediente)));
      }
      return base?.(fn, params);
    });

    const confirmacion = service.confirmar();
    await new Promise((resolve) => setTimeout(resolve));
    expect(service.confirmando()).toBe(true);
    await expect(service.confirmar()).resolves.toBeNull();

    liberar(undefined);
    await confirmacion;
    expect(service.confirmando()).toBe(false);
    expect(llamadasA(crearSolicitudAutoprestamo)).toHaveLength(1);
  });

  it('no muestra el expediente anterior mientras carga uno nuevo', async () => {
    let responder: (valor: unknown) => void = () => undefined;
    invoke.mockImplementationOnce(() => new Promise((resolve) => (responder = resolve)));

    const carga = service.iniciar();
    expect(service.elegibilidad()).toBeNull();

    responder(credencial());
    await carga;
    expect(service.elegibilidad()?.habilitado).toBe(true);
  });

  it('si el servidor rechaza la solicitud explica el motivo y conserva la bandeja', async () => {
    await service.agregar('BTK-2026-777');
    await service.agregar('BTK-2026-ROTO');

    await expect(service.confirmar()).rejects.toThrow('BTK-2026-ROTO no está disponible');

    expect(service.bandeja().map((item) => item.identificador)).toEqual([
      'BTK-2026-777',
      'BTK-2026-ROTO',
    ]);
    expect(service.confirmando()).toBe(false);
  });

  it('ignora una segunda confirmación simultánea', async () => {
    await service.agregar('BTK-2026-777');

    const [primera, segunda] = await Promise.all([service.confirmar(), service.confirmar()]);

    expect(llamadasA(crearSolicitudAutoprestamo)).toHaveLength(1);
    expect(primera?.ejemplares).toHaveLength(1);
    expect(segunda).toBeNull();
  });
});
