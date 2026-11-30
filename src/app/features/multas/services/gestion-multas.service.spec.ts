import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { condonarMulta } from '../../../core/api/fn/multas/condonar-multa';
import { listarMultas } from '../../../core/api/fn/multas/listar-multas';
import { pagarMultaEfectivo } from '../../../core/api/fn/multas/pagar-multa-efectivo';
import { registrarSancionMaterial } from '../../../core/api/fn/multas/registrar-sancion-material';
import { sincronizarRetrasosMultas } from '../../../core/api/fn/multas/sincronizar-retrasos-multas';
import { listarPrestamos } from '../../../core/api/fn/prestamos/listar-prestamos';
import { crearPrestamo } from '../../lector/testing/prestamos.fixture';
import { crearMultaAdmin, paginaMultas } from '../testing/multas.fixture';
import { GestionMultasService } from './gestion-multas.service';

describe('GestionMultasService', () => {
  const invoke = vi.fn();
  let service: GestionMultasService;

  const llamadasA = (fn: unknown): unknown[][] =>
    invoke.mock.calls.filter(([llamada]) => llamada === fn);

  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue(paginaMultas([]));
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
    service = TestBed.inject(GestionMultasService);
  });

  it('carga el padrón de pendientes con filtros, página y búsqueda recortada', async () => {
    service.motivo.set('DANO_MATERIAL');
    service.busqueda.set('  2023 ');
    service.pagina.set(2);

    await service.cargar();

    expect(invoke).toHaveBeenCalledWith(listarMultas, {
      page: 2,
      limit: 10,
      estado: 'PENDIENTE',
      motivo: 'DANO_MATERIAL',
      busqueda: '2023',
    });
  });

  it('carga el historial con el estado elegido y sin búsqueda vacía', async () => {
    service.vista.set('HISTORIAL');
    service.estadoHistorial.set('CONDONADA');

    await service.cargar();

    expect(invoke).toHaveBeenCalledWith(listarMultas, {
      page: 1,
      limit: 10,
      estado: 'CONDONADA',
      motivo: undefined,
      busqueda: undefined,
    });
  });

  it('descarta una respuesta vieja si cambió la búsqueda', async () => {
    let responder: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)));
    const vieja = service.cargar();
    const nueva = crearMultaAdmin({ id: 'nueva' });
    invoke.mockResolvedValueOnce(paginaMultas([nueva]));
    await service.cargar();

    responder(paginaMultas([crearMultaAdmin({ id: 'vieja' })]));
    await vieja;

    expect(service.items().map((m) => m.id)).toEqual(['nueva']);
  });

  it('expone el mensaje del backend si falla la carga', async () => {
    invoke.mockRejectedValueOnce({ status: 500, error: { message: 'Base caída.' } });

    await service.cargar();

    expect(service.error()).toBe('Base caída.');
    expect(service.loading()).toBe(false);
  });

  it('calcula el resumen recorriendo todas las páginas', async () => {
    const ahora = new Date();
    const esteMes = new Date(ahora.getFullYear(), ahora.getMonth(), 2, 12).toISOString();
    const mesPasado = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 2, 12).toISOString();
    invoke.mockImplementation((_fn: unknown, params: { estado: string; page: number }) => {
      if (params.estado === 'PENDIENTE') {
        return Promise.resolve(
          params.page === 1
            ? paginaMultas(
                [crearMultaAdmin({ monto: 60 }), crearMultaAdmin({ id: 'm2', monto: 40 })],
                1,
                2,
                3,
              )
            : paginaMultas([crearMultaAdmin({ id: 'm3', usuarioId: 'u2', monto: 100 })], 2, 2, 3),
        );
      }
      return Promise.resolve(
        paginaMultas([
          crearMultaAdmin({
            id: 'p1',
            estado: 'PAGADA_EFECTIVO',
            monto: 30,
            fechaResolucion: esteMes,
          }),
          crearMultaAdmin({
            id: 'p2',
            estado: 'PAGADA_EFECTIVO',
            monto: 99,
            fechaResolucion: mesPasado,
          }),
        ]),
      );
    });

    await service.cargarResumen();

    expect(service.resumen()).toEqual({
      totalPendiente: 200,
      usuariosConSaldo: 2,
      pendientes: 3,
      recaudadoMes: 30,
      pagosMes: 1,
    });
    expect(llamadasA(listarMultas)).toHaveLength(3);
  });

  it('no cuenta dos veces una multa repetida entre páginas', async () => {
    invoke.mockImplementation((_fn: unknown, params: { estado: string; page: number }) =>
      Promise.resolve(
        params.estado === 'PENDIENTE'
          ? paginaMultas(
              [crearMultaAdmin({ id: params.page === 1 ? 'a' : 'a', monto: 50 })],
              params.page,
              2,
              2,
            )
          : paginaMultas([]),
      ),
    );

    await service.cargarResumen();

    expect(service.resumen()?.totalPendiente).toBe(50);
    expect(service.resumen()?.pendientes).toBe(1);
  });

  it('descarta un resumen viejo que llega después de uno nuevo', async () => {
    let responderViejo: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (responderViejo = resolve)));
    invoke.mockResolvedValueOnce(paginaMultas([]));
    const viejo = service.cargarResumen();
    invoke.mockResolvedValue(paginaMultas([]));
    await service.cargarResumen();

    responderViejo(paginaMultas([crearMultaAdmin({ monto: 999 })]));
    await viejo;

    expect(service.resumen()?.totalPendiente).toBe(0);
  });

  it('vuelve a la última página si la actual quedó vacía', async () => {
    service.pagina.set(3);
    invoke.mockImplementation(
      (_fn: unknown, params: { page: number; estado: string; limit: number }) => {
        if (params.limit === 100) {
          return Promise.resolve(paginaMultas([]));
        }
        return Promise.resolve(
          params.page === 3
            ? paginaMultas([], 3, 2, 20)
            : paginaMultas([crearMultaAdmin({ id: 'ultima' })], 2, 2, 20),
        );
      },
    );

    await service.cargar();

    expect(service.pagina()).toBe(2);
    expect(service.items().map((m) => m.id)).toEqual(['ultima']);
  });

  it('cobra sin enviar un folio vacío y recarga lista y resumen', async () => {
    invoke.mockResolvedValueOnce(crearMultaAdmin({ estado: 'PAGADA_EFECTIVO' }));

    await service.pagar('m1', '   ');

    expect(invoke).toHaveBeenCalledWith(pagarMultaEfectivo, { id: 'm1', body: {} });
    expect(llamadasA(listarMultas).length).toBeGreaterThanOrEqual(2);
    expect(service.procesandoId()).toBeNull();
  });

  it('cobra con el folio recortado', async () => {
    invoke.mockResolvedValueOnce(crearMultaAdmin());

    await service.pagar('m1', ' REC-7 ');

    expect(invoke).toHaveBeenCalledWith(pagarMultaEfectivo, {
      id: 'm1',
      body: { folioReciboEfectivo: 'REC-7' },
    });
  });

  it('ignora una segunda acción mientras otra está en curso', async () => {
    let terminar: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (terminar = resolve)));

    const primera = service.pagar('m1');
    await service.condonar('m1', 'Justificación suficiente');
    expect(llamadasA(condonarMulta)).toHaveLength(0);

    terminar(crearMultaAdmin());
    await primera;
  });

  it('lanza el mensaje del backend y recarga si la multa ya estaba resuelta', async () => {
    invoke.mockRejectedValueOnce({ status: 409, error: { message: 'La multa ya fue pagada.' } });

    await expect(service.pagar('m1')).rejects.toThrow('La multa ya fue pagada.');

    expect(llamadasA(listarMultas).length).toBeGreaterThanOrEqual(1);
    expect(service.procesandoId()).toBeNull();
  });

  it('no condona con menos de 10 caracteres', async () => {
    await expect(service.condonar('m1', ' corta  ')).rejects.toThrow('al menos 10 caracteres');

    expect(llamadasA(condonarMulta)).toHaveLength(0);
  });

  it('condona con la justificación recortada', async () => {
    invoke.mockResolvedValueOnce(crearMultaAdmin({ estado: 'CONDONADA' }));

    await service.condonar('m1', '  Alumno con beca y justificante  ');

    expect(invoke).toHaveBeenCalledWith(condonarMulta, {
      id: 'm1',
      body: { justificacionCondonacion: 'Alumno con beca y justificante' },
    });
  });

  it('registra una sanción y recarga', async () => {
    invoke.mockResolvedValueOnce(crearMultaAdmin({ motivo: 'DANO_MATERIAL' }));
    const dto = { prestamoId: 'p1', motivo: 'DANO_MATERIAL' as const, monto: 250 };

    await service.sancionar(dto, crearPrestamo({ id: 'p1' }));

    expect(invoke).toHaveBeenCalledWith(registrarSancionMaterial, { body: dto });
    expect(llamadasA(listarMultas).length).toBeGreaterThanOrEqual(1);
  });

  it('no sanciona un préstamo devuelto que ya tuvo una multa', async () => {
    const prestamo = crearPrestamo({ id: 'p9', estado: 'DEVUELTO' });
    invoke.mockResolvedValueOnce(
      paginaMultas([
        crearMultaAdmin({ prestamoId: 'p9', motivo: 'RETRASO', estado: 'PAGADA_EFECTIVO' }),
      ]),
    );

    await expect(
      service.sancionar({ prestamoId: 'p9', motivo: 'DANO_MATERIAL', monto: 100 }, prestamo),
    ).rejects.toThrow('ya fue devuelto y tuvo una multa');

    expect(llamadasA(registrarSancionMaterial)).toHaveLength(0);
    expect(invoke).toHaveBeenCalledWith(listarMultas, {
      page: 1,
      limit: 100,
      usuarioId: prestamo.lector.id,
    });
  });

  it('sanciona un préstamo devuelto sin multas previas', async () => {
    const prestamo = crearPrestamo({ id: 'p9', estado: 'DEVUELTO' });
    invoke.mockResolvedValueOnce(paginaMultas([crearMultaAdmin({ prestamoId: 'otro' })]));

    await service.sancionar({ prestamoId: 'p9', motivo: 'DANO_MATERIAL', monto: 100 }, prestamo);

    expect(llamadasA(registrarSancionMaterial)).toHaveLength(1);
  });

  it('no limita los préstamos que siguen activos', async () => {
    const prestamo = crearPrestamo({ id: 'p9', estado: 'ACTIVO' });

    await service.sancionar({ prestamoId: 'p9', motivo: 'DANO_MATERIAL', monto: 100 }, prestamo);

    expect(
      llamadasA(listarMultas).filter(([, params]) => (params as { usuarioId?: string }).usuarioId),
    ).toHaveLength(0);
    expect(llamadasA(registrarSancionMaterial)).toHaveLength(1);
  });

  it('sincroniza retrasos y devuelve el resultado', async () => {
    const resultado = {
      fechaEjecucion: '2026-11-29T18:00:00.000Z',
      multasActualizadas: 1,
      multasCreadas: 2,
      prestamosMarcadosVencidos: 2,
      prestamosVencidosProcesados: 3,
      tarifaDiariaAplicada: 15,
    };
    invoke.mockResolvedValueOnce(resultado);

    await expect(service.sincronizarRetrasos()).resolves.toEqual(resultado);
    expect(llamadasA(sincronizarRetrasosMultas)).toHaveLength(1);
  });

  it('no repite un préstamo que la API devuelve duplicado', async () => {
    invoke.mockResolvedValueOnce({ items: [{ id: 'p1' }, { id: 'p1' }, { id: 'p2' }], meta: {} });

    const prestamos = await service.buscarPrestamos('Gamma');

    expect(prestamos.map((prestamo) => prestamo.id)).toEqual(['p1', 'p2']);
  });

  it('busca préstamos por término', async () => {
    invoke.mockResolvedValueOnce({ items: [{ id: 'p1' }], meta: {} });

    await expect(service.buscarPrestamos('  Gamma ')).resolves.toEqual([{ id: 'p1' }]);
    expect(invoke).toHaveBeenCalledWith(listarPrestamos, { page: 1, limit: 10, search: 'Gamma' });
  });
});
