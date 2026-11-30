import { TestBed } from '@angular/core/testing';
import { Api } from '../../core/api/api';
import { obtenerDetalleLibroCatalogo } from '../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import { obtenerMiCredencial } from '../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../core/api/models/mi-credencial-digital-response-dto';
import { crearPrestamo } from '../lector/testing/prestamos.fixture';
import { AutoprestamoService } from './autoprestamo.service';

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

const libro = {
  id: 'l1',
  titulo: 'Introducción a los Algoritmos',
  autor: 'Thomas H. Cormen',
  isbn: '9780262033848',
  portadaUrl: '',
};

const detalle = (disponibles: number) => ({
  id: 'l1',
  titulo: libro.titulo,
  autores: [{ id: 1, nombreCompleto: 'Thomas H. Cormen', esAutorPrincipal: true }],
  portadaUrl: '',
  ejemplares: [
    ...Array.from({ length: disponibles }, (_, i) => ({
      id: `e${i}`,
      codigoInventario: `BTK-2026-00${i}`,
      estado: 'DISPONIBLE',
      pasillo: 'A-02',
      estante: '04',
      nivelRepisa: null,
      signaturaTopografica: '005.13 COR',
    })),
    {
      id: 'eP',
      codigoInventario: 'BTK-2026-PRE',
      estado: 'PRESTADO',
      pasillo: 'A-02',
      estante: '04',
      nivelRepisa: null,
      signaturaTopografica: '005.13 COR',
    },
  ],
});

describe('AutoprestamoService', () => {
  const invoke = vi.fn();
  let service: AutoprestamoService;
  let disponibles = 2;
  let expediente = credencial();

  const llamadasA = (fn: unknown): unknown[][] =>
    invoke.mock.calls.filter(([llamada]) => llamada === fn);

  beforeEach(async () => {
    disponibles = 2;
    expediente = credencial();
    invoke.mockReset();
    invoke.mockImplementation(
      (fn: unknown, params?: { body?: { identificadorEjemplar: string } }) => {
        if (fn === obtenerMiCredencial) {
          return Promise.resolve(expediente);
        }
        if (fn === getBooksInventory) {
          return Promise.resolve({
            data: [libro],
            meta: { page: 1, limit: 5, totalItems: 1, totalPages: 1 },
          });
        }
        if (fn === obtenerDetalleLibroCatalogo) {
          return Promise.resolve(detalle(disponibles));
        }
        if (fn === registrarPrestamo) {
          const codigo = params?.body?.identificadorEjemplar ?? '';
          if (codigo === 'BTK-2026-ROTO') {
            return Promise.reject({
              status: 409,
              error: { message: 'El ejemplar no está disponible.' },
            });
          }
          return Promise.resolve(
            crearPrestamo({
              id: `p-${codigo}`,
              ejemplar: { ...crearPrestamo().ejemplar, codigoInventario: codigo },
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

  it('agrega por ISBN con título y un ejemplar disponible distinto cada vez', async () => {
    await service.agregar(' 9780262033848 ');
    await service.agregar('9780262033848');

    expect(service.bandeja().map((item) => item.titulo)).toEqual([libro.titulo, libro.titulo]);
    expect(service.bandeja().map((item) => item.identificador)).toEqual([
      'BTK-2026-000',
      'BTK-2026-001',
    ]);
    await expect(service.agregar('9780262033848')).rejects.toThrow(
      'No hay más ejemplares disponibles',
    );
  });

  it('agrega un código de ejemplar para verificarlo al confirmar', async () => {
    await service.agregar('btk-2026-777');

    expect(service.bandeja()[0]).toEqual(
      expect.objectContaining({ identificador: 'BTK-2026-777', verificado: false }),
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

  it('confirma un préstamo por libro con la matrícula y arma el ticket', async () => {
    await service.agregar('BTK-2026-777');
    await service.agregar('9780262033848');

    const ticket = await service.confirmar();

    expect(llamadasA(registrarPrestamo).map(([, params]) => params)).toEqual([
      { body: { identificadorUsuario: '20210482', identificadorEjemplar: 'BTK-2026-777' } },
      { body: { identificadorUsuario: '20210482', identificadorEjemplar: 'BTK-2026-000' } },
    ]);
    expect(ticket?.prestamos.map((p) => p.id)).toEqual(['p-BTK-2026-777', 'p-BTK-2026-000']);
    expect(ticket?.folio).toBe('AP-P-BTK-20');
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
    expect(llamadasA(registrarPrestamo)).toHaveLength(1);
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

  it('conserva los creados y reporta el que falló', async () => {
    await service.agregar('BTK-2026-777');
    await service.agregar('BTK-2026-ROTO');

    const ticket = await service.confirmar();

    expect(ticket?.prestamos).toHaveLength(1);
    expect(ticket?.fallidos).toEqual([
      { identificador: 'BTK-2026-ROTO', mensaje: 'El ejemplar no está disponible.' },
    ]);
  });

  it('ignora una segunda confirmación simultánea', async () => {
    await service.agregar('BTK-2026-777');

    const [primera, segunda] = await Promise.all([service.confirmar(), service.confirmar()]);

    expect(llamadasA(registrarPrestamo)).toHaveLength(1);
    expect(primera?.prestamos).toHaveLength(1);
    expect(segunda).toBeNull();
  });
});
