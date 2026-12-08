import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { AuthService } from '../../../core/auth/auth.service';
import { MiCredencialService } from './mi-credencial.service';

describe('MiCredencialService', () => {
  const invoke = vi.fn();
  const currentUser = signal<{ id: string } | null>({ id: 'u1' });
  let service: MiCredencialService;

  beforeEach(() => {
    invoke.mockReset();
    currentUser.set({ id: 'u1' });
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    service = TestBed.inject(MiCredencialService);
  });

  it('descarta una credencial tardía de la sesión anterior', async () => {
    let responder: (valor: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)));
    const tardia = service.cargar();

    currentUser.set({ id: 'u2' });
    const propia = { usuario: { id: 'u2' } };
    invoke.mockResolvedValueOnce(propia);
    await service.cargar();
    responder({ usuario: { id: 'u1' } });
    await tardia;

    expect(service.credencial()).toEqual(propia);
  });

  it('descarta un error tardío de la sesión anterior', async () => {
    let fallar: (motivo: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((_, reject) => (fallar = reject)));
    const tardia = service.cargar();

    currentUser.set({ id: 'u2' });
    invoke.mockResolvedValueOnce({ usuario: { id: 'u2' } });
    await service.cargar();
    fallar({ status: 404 });
    await tardia;

    expect(service.error()).toBeNull();
  });

  it('no expone la credencial tras cambiar de sesión', async () => {
    invoke.mockResolvedValueOnce({ usuario: { id: 'u1' } });
    await service.cargar();

    currentUser.set({ id: 'u2' });

    expect(service.credencial()).toBeNull();
  });
});
