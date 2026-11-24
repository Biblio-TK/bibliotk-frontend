import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { obtenerAdeudosPorUsuario } from '../../../core/api/fn/multas/obtener-adeudos-por-usuario';
import { AuthService } from '../../../core/auth/auth.service';
import { crearMulta } from '../testing/prestamos.fixture';
import { MisMultasService } from './mis-multas.service';

describe('MisMultasService', () => {
  const invoke = vi.fn();
  const currentUser = signal<{ id: string } | null>({ id: 'u1' });
  let service: MisMultasService;

  beforeEach(() => {
    invoke.mockReset();
    currentUser.set({ id: 'u1' });
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    service = TestBed.inject(MisMultasService);
  });

  it('consulta las multas propias y las agrupa por préstamo', async () => {
    invoke.mockResolvedValue({ multas: [crearMulta(), crearMulta({ id: 'm2' })] });

    await service.cargar();

    expect(invoke).toHaveBeenCalledWith(obtenerAdeudosPorUsuario, { usuarioId: 'u1' });
    expect(service.porPrestamo()?.get('h1')).toHaveLength(2);
  });

  it('distingue entre no tener multas y no poder consultarlas', async () => {
    invoke.mockRejectedValue({ status: 500 });

    await service.cargar();

    expect(service.porPrestamo()).toBeNull();
    expect(service.error()).toBe(true);
  });

  it('no expone multas de otra sesión', async () => {
    invoke.mockResolvedValue({ multas: [crearMulta()] });
    await service.cargar();

    currentUser.set({ id: 'u2' });

    expect(service.porPrestamo()).toBeNull();
  });
});
