import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { obtenerMisPrestamos } from '../../../core/api/fn/prestamos/obtener-mis-prestamos';
import { renovarPrestamo } from '../../../core/api/fn/prestamos/renovar-prestamo';
import { AuthService } from '../../../core/auth/auth.service';
import { crearPanel, crearPrestamo } from '../testing/prestamos.fixture';
import { MisPrestamosService } from './mis-prestamos.service';

describe('MisPrestamosService', () => {
  const invoke = vi.fn();
  const currentUser = signal<{ id: string } | null>({ id: 'u1' });
  let service: MisPrestamosService;

  beforeEach(() => {
    invoke.mockReset();
    currentUser.set({ id: 'u1' });
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    service = TestBed.inject(MisPrestamosService);
  });

  it('carga el panel desde /prestamos/mis-prestamos', async () => {
    const panel = crearPanel();
    invoke.mockResolvedValue(panel);

    await service.cargar();

    expect(invoke).toHaveBeenCalledWith(obtenerMisPrestamos);
    expect(obtenerMisPrestamos.PATH).toBe('/prestamos/mis-prestamos');
    expect(service.panel()).toEqual(panel);
    expect(service.loading()).toBe(false);
  });

  it('expone el mensaje del backend cuando falla la carga', async () => {
    invoke.mockRejectedValue({ status: 403, error: { message: 'Cuenta suspendida.' } });

    await service.cargar();

    expect(service.panel()).toBeNull();
    expect(service.error()).toBe('Cuenta suspendida.');
  });

  it('no expone el panel de la sesión anterior', async () => {
    invoke.mockResolvedValue(crearPanel());
    await service.cargar();

    currentUser.set({ id: 'u2' });

    expect(service.panel()).toBeNull();
  });

  it('descarta una respuesta tardía de la sesión anterior', async () => {
    let responder: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)));
    const tardia = service.cargar();

    currentUser.set({ id: 'u2' });
    const propio = crearPanel({ prestamosActivosCount: 7 });
    invoke.mockResolvedValueOnce(propio);
    await service.cargar();
    responder(crearPanel());
    await tardia;

    expect(service.panel()).toEqual(propio);
  });

  it('renueva con el id del préstamo y recarga el panel', async () => {
    invoke.mockResolvedValueOnce(crearPanel());
    await service.cargar();
    const renovado = crearPrestamo({ renovacionesDisponibles: 0 });
    const recargado = crearPanel({ prestamosActivos: [renovado] });
    invoke.mockResolvedValueOnce(renovado).mockResolvedValueOnce(recargado);

    await service.renovar('p1');

    expect(invoke).toHaveBeenNthCalledWith(2, renovarPrestamo, { id: 'p1' });
    expect(invoke).toHaveBeenNthCalledWith(3, obtenerMisPrestamos);
    expect(service.panel()).toEqual(recargado);
    expect(service.renovandoId()).toBeNull();
  });

  it('ignora una segunda renovación simultánea', async () => {
    let resolver: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (resolver = resolve)));
    invoke.mockResolvedValue(crearPanel());

    const primera = service.renovar('p1');
    await service.renovar('p1');
    expect(invoke).toHaveBeenCalledTimes(1);

    resolver(crearPrestamo());
    await primera;
  });

  it('rechaza con el mensaje del backend y conserva el panel', async () => {
    const panel = crearPanel();
    invoke.mockResolvedValueOnce(panel);
    await service.cargar();
    invoke.mockRejectedValueOnce({ status: 409, error: { message: 'Límite alcanzado.' } });

    await expect(service.renovar('p1')).rejects.toThrow('Límite alcanzado.');

    expect(service.panel()).toEqual(panel);
    expect(service.renovandoId()).toBeNull();
  });

  it('conserva la renovación aplicada si falla la recarga', async () => {
    invoke.mockResolvedValueOnce(crearPanel());
    await service.cargar();
    const renovado = crearPrestamo({ renovacionesDisponibles: 0 });
    invoke.mockResolvedValueOnce(renovado).mockRejectedValueOnce({ status: 0 });

    await service.renovar('p1');

    expect(service.panel()?.prestamosActivos[0].renovacionesDisponibles).toBe(0);
  });

  it.each([
    [{ estatusVigencia: 'VENCIDO' as const }, 10, 'Préstamo vencido: devuélvelo en mostrador.'],
    [{}, 10, 'Tienes adeudos pendientes.'],
    [
      { renovacionesDisponibles: 0, renovacionesUsadas: 1, puedeRenovarse: false },
      0,
      'Ya utilizaste tu única renovación',
    ],
    [{ renovacionesDisponibles: 0, renovacionesUsadas: 0 }, 0, 'Sin renovaciones disponibles.'],
    [
      {
        renovacionesDisponibles: 1,
        puedeRenovarse: false,
        fechaHabilitacionRenovacion: '2026-11-29T18:00:00.000Z',
      },
      0,
      'Disponible a partir del 29/11/2026',
    ],
    [
      {
        renovacionesDisponibles: 1,
        puedeRenovarse: true,
        estatusVigencia: 'POR_VENCER' as const,
      },
      0,
      null,
    ],
  ])('explica por qué no se puede renovar (%#)', async (cambios, adeudo, esperado) => {
    invoke.mockResolvedValue(crearPanel({ multasPendientesTotal: adeudo }));
    await service.cargar();

    expect(service.motivoNoRenovable(crearPrestamo(cambios))).toBe(esperado);
  });
});
