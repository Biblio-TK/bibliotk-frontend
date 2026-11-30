import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api } from '../../../core/api/api';
import { dictaminarUsuario } from '../../../core/api/fn/usuarios/dictaminar-usuario';
import { listarUsuarios } from '../../../core/api/fn/usuarios/listar-usuarios';
import { AuthService } from '../../../core/auth/auth.service';
import { crearUsuario } from '../testing/usuarios.fixture';
import { DictamenUsuariosService } from './dictamen-usuarios.service';

describe('DictamenUsuariosService', () => {
  const invoke = vi.fn();
  const currentUser = signal<{ id: string } | null>({ id: 'personal-1' });
  let service: DictamenUsuariosService;
  let enServidor = [crearUsuario({ id: 'u1' })];
  const llamadasDictamen = (): unknown[][] =>
    invoke.mock.calls.filter(([fn]) => fn === dictaminarUsuario);

  beforeEach(() => {
    invoke.mockReset();
    enServidor = [crearUsuario({ id: 'u1', estado: 'PENDIENTE' })];
    invoke.mockImplementation((fn: unknown) =>
      fn === listarUsuarios
        ? Promise.resolve({
            data: enServidor,
            meta: { page: 1, limit: 10, totalItems: enServidor.length, totalPages: 1 },
          })
        : Promise.resolve({ usuario: crearUsuario({ estado: 'ACTIVO' }), credencialQr: null }),
    );
    currentUser.set({ id: 'personal-1' });
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    service = TestBed.inject(DictamenUsuariosService);
  });

  it.each([
    ['APROBAR', undefined, { nuevoEstado: 'ACTIVO', aprobadoPorId: 'personal-1' }],
    ['REACTIVAR', undefined, { nuevoEstado: 'ACTIVO', aprobadoPorId: 'personal-1' }],
    [
      'RECHAZAR',
      '  Documentos ilegibles ',
      {
        nuevoEstado: 'RECHAZADO',
        aprobadoPorId: 'personal-1',
        motivoRechazoOSuspension: 'Documentos ilegibles',
      },
    ],
    [
      'SUSPENDER',
      'Adeudo reiterado',
      {
        nuevoEstado: 'SUSPENDIDO',
        aprobadoPorId: 'personal-1',
        motivoRechazoOSuspension: 'Adeudo reiterado',
      },
    ],
  ] as const)('%s envía el dictamen correcto', async (accion, motivo, body) => {
    const previo = {
      APROBAR: 'PENDIENTE',
      RECHAZAR: 'PENDIENTE',
      SUSPENDER: 'ACTIVO',
      REACTIVAR: 'SUSPENDIDO',
    } as const;
    const usuario = crearUsuario({ id: 'u1', estado: previo[accion] });
    enServidor = [usuario];
    await service.dictaminar(usuario, accion, motivo);

    expect(invoke).toHaveBeenCalledWith(dictaminarUsuario, { id: 'u1', body });
  });

  it('no rechaza sin motivo', async () => {
    await expect(service.dictaminar(crearUsuario({ id: 'u1' }), 'RECHAZAR', '   ')).rejects.toThrow(
      'motivo',
    );

    expect(llamadasDictamen()).toHaveLength(0);
  });

  it('no dictamina sin un usuario en sesión', async () => {
    currentUser.set(null);

    await expect(service.dictaminar(crearUsuario({ id: 'u1' }), 'APROBAR')).rejects.toThrow(
      'sesión',
    );
    expect(llamadasDictamen()).toHaveLength(0);
  });

  it('ignora un segundo dictamen mientras otro está en curso', async () => {
    let terminar: (valor: unknown) => void = () => undefined;
    const base = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === dictaminarUsuario
        ? new Promise((resolve) => (terminar = resolve))
        : base?.(fn, params),
    );

    const primero = service.dictaminar(crearUsuario({ id: 'u1' }), 'APROBAR');
    await expect(service.dictaminar(crearUsuario({ id: 'u1' }), 'APROBAR')).resolves.toBeNull();
    expect(llamadasDictamen()).toHaveLength(1);

    terminar({ usuario: crearUsuario(), credencialQr: null });
    await primero;
    expect(service.procesandoId()).toBeNull();
  });

  it('lanza el mensaje del backend si la solicitud ya fue dictaminada', async () => {
    const base = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === dictaminarUsuario
        ? Promise.reject({ status: 409, error: { message: 'La cuenta ya fue dictaminada.' } })
        : base?.(fn, params),
    );

    await expect(service.dictaminar(crearUsuario({ id: 'u1' }), 'APROBAR')).rejects.toThrow(
      'La cuenta ya fue dictaminada.',
    );
    expect(service.procesandoId()).toBeNull();
  });

  it('no dictamina si otra persona ya cambió el estado de la cuenta', async () => {
    enServidor = [crearUsuario({ id: 'u1', estado: 'ACTIVO' })];

    await expect(
      service.dictaminar(crearUsuario({ id: 'u1', estado: 'PENDIENTE' }), 'APROBAR'),
    ).rejects.toThrow('ya está Activo');
    expect(invoke).toHaveBeenCalledWith(
      listarUsuarios,
      expect.objectContaining({ search: '20269001' }),
    );
    expect(llamadasDictamen()).toHaveLength(0);
  });

  it('no dictamina una cuenta que ya no existe', async () => {
    enServidor = [];

    await expect(service.dictaminar(crearUsuario({ id: 'u1' }), 'APROBAR')).rejects.toThrow(
      'ya no existe',
    );
    expect(llamadasDictamen()).toHaveLength(0);
  });

  it('lista solicitudes pendientes paginadas', async () => {
    await service.listarSolicitudes(2, '  Clau ');

    expect(invoke).toHaveBeenCalledWith(listarUsuarios, {
      page: 2,
      limit: 10,
      estado: 'PENDIENTE',
      search: 'Clau',
    });
  });

  it('cuenta las solicitudes pendientes', async () => {
    enServidor = Array.from({ length: 7 }, (_, i) => crearUsuario({ id: `x${i}` }));

    await expect(service.contarPendientes()).resolves.toBe(7);
    expect(invoke).toHaveBeenCalledWith(listarUsuarios, { page: 1, limit: 1, estado: 'PENDIENTE' });
  });
});
