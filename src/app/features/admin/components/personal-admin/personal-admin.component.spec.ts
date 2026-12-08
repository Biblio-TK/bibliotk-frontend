import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { mfaResetUsuario } from '../../../../core/api/fn/auth-mfa/mfa-reset-usuario';
import { actualizarPersonal } from '../../../../core/api/fn/usuarios/actualizar-personal';
import { crearPersonal } from '../../../../core/api/fn/usuarios/crear-personal';
import { darDeBajaPersonal } from '../../../../core/api/fn/usuarios/dar-de-baja-personal';
import { listarPersonal } from '../../../../core/api/fn/usuarios/listar-personal';
import type { EstadoMfaPersonalDto } from '../../../../core/api/models/estado-mfa-personal-dto';
import type { PersonalConMfaDto } from '../../../../core/api/models/personal-con-mfa-dto';
import type { UsuarioPublicoDto } from '../../../../core/api/models/usuario-publico-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { MfaCanceladoError } from '../../../../core/services/api-error.util';
import { crearUsuario } from '../../../usuarios/testing/usuarios.fixture';
import { INSTRUCCIONES_POST_RESET_MFA, PersonalAdminComponent } from './personal-admin.component';

const crearMiembroPersonal = (
  cambios: Partial<PersonalConMfaDto> & { mfa?: Partial<EstadoMfaPersonalDto> } = {},
): PersonalConMfaDto => {
  const { mfa, ...resto } = cambios;
  const base = crearUsuario(resto);
  return {
    ...base,
    mfa: {
      habilitado: true,
      bloqueadoHasta: null,
      fechaActivacion: '2026-11-20T12:00:00.000Z',
      ...mfa,
    },
  };
};

describe('PersonalAdminComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<PersonalAdminComponent>;
  let listaPersonal: PersonalConMfaDto[];
  let descriptorClipboardOriginal: PropertyDescriptor | undefined;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 4; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  const escribirInput = (selector: string, valor: string): HTMLInputElement => {
    const input = document.body.querySelector(selector) as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
  };

  const cambiarSelect = (selector: string, valor: string): HTMLSelectElement => {
    const select = document.body.querySelector(selector) as HTMLSelectElement;
    select.value = valor;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return select;
  };

  beforeEach(async () => {
    descriptorClipboardOriginal = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    listaPersonal = [
      crearMiembroPersonal({
        id: 'admin-1',
        nombre: 'Ada',
        apellidos: 'Admin',
        matriculaOIdentificador: 'ADM-001',
        email: 'admin@bibliotk.utt.edu.mx',
        rol: 'ADMIN',
        estado: 'ACTIVO',
        carreraOArea: 'Dirección',
        mfa: {
          habilitado: true,
          bloqueadoHasta: null,
          fechaActivacion: '2026-11-15T18:30:00.000Z',
        },
      }),
      crearMiembroPersonal({
        id: 'bib-2',
        nombre: 'Laura',
        apellidos: 'Mendoza',
        matriculaOIdentificador: 'BIB-002',
        email: 'biblio@bibliotk.utt.edu.mx',
        rol: 'BIBLIOTECARIO',
        estado: 'ACTIVO',
        carreraOArea: 'Circulación',
        mfa: {
          habilitado: true,
          bloqueadoHasta: null,
          fechaActivacion: '2026-11-20T12:00:00.000Z',
        },
      }),
      crearMiembroPersonal({
        id: 'bib-3',
        nombre: 'Carlos',
        apellidos: 'Rojas',
        matriculaOIdentificador: 'BIB-003',
        email: 'carlos@bibliotk.utt.edu.mx',
        rol: 'BIBLIOTECARIO',
        estado: 'INACTIVO',
        carreraOArea: null,
        mfa: {
          habilitado: false,
          bloqueadoHasta: null,
          fechaActivacion: null,
        },
      }),
      crearMiembroPersonal({
        id: 'bib-4',
        nombre: 'Elena',
        apellidos: 'Vargas',
        matriculaOIdentificador: 'BIB-004',
        email: 'elena@bibliotk.utt.edu.mx',
        rol: 'BIBLIOTECARIO',
        estado: 'ACTIVO',
        carreraOArea: 'Acervo',
        mfa: {
          habilitado: true,
          bloqueadoHasta: new Date(Date.now() + 25 * 60_000).toISOString(),
          fechaActivacion: '2026-11-25T15:00:00.000Z',
        },
      }),
    ];

    invoke.mockReset();
    invoke.mockImplementation((fn: unknown, params?: Record<string, unknown>) => {
      if (fn === listarPersonal) {
        return Promise.resolve({
          data: listaPersonal,
          meta: { page: 1, limit: 20, totalItems: listaPersonal.length, totalPages: 1 },
        });
      }
      if (fn === crearPersonal) {
        const body = params?.['body'] as Record<string, unknown>;
        const creado = crearMiembroPersonal({
          id: 'bib-nuevo',
          matriculaOIdentificador: String(body['matriculaOIdentificador']),
          nombre: String(body['nombre']),
          apellidos: String(body['apellidos']),
          email: String(body['email']),
          rol: body['rol'] as UsuarioPublicoDto['rol'],
          estado: 'ACTIVO',
          mfa: { habilitado: false, bloqueadoHasta: null, fechaActivacion: null },
        });
        listaPersonal = [...listaPersonal, creado];
        return Promise.resolve(creado);
      }
      if (fn === actualizarPersonal) {
        const id = String(params?.['id']);
        const body = params?.['body'] as Partial<UsuarioPublicoDto>;
        listaPersonal = listaPersonal.map((m) => (m.id === id ? { ...m, ...body } : m));
        return Promise.resolve(listaPersonal.find((m) => m.id === id));
      }
      if (fn === darDeBajaPersonal) {
        const id = String(params?.['id']);
        listaPersonal = listaPersonal.map((m) =>
          m.id === id ? { ...m, estado: 'INACTIVO' as const } : m,
        );
        return Promise.resolve(listaPersonal.find((m) => m.id === id));
      }
      if (fn === mfaResetUsuario) {
        return Promise.resolve({
          usuarioId: String(params?.['id']),
          reiniciado: true,
        });
      }
      return Promise.resolve(undefined);
    });

    TestBed.configureTestingModule({
      imports: [PersonalAdminComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 'admin-1', rol: 'ADMIN', nombre: 'Ada', apellidos: 'Admin' }),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(PersonalAdminComponent);
    await estabilizar();
  });

  afterEach(() => {
    if (descriptorClipboardOriginal) {
      Object.defineProperty(navigator, 'clipboard', descriptorClipboardOriginal);
    } else {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
    fixture.destroy();
  });

  it('muestra insignias MFA por estado y oculta acciones en cuenta propia o "Reiniciar MFA" cuando no hay MFA', () => {
    const filas = el().querySelectorAll('[data-testid="personal-admin-item"]');
    expect(filas).toHaveLength(4);

    // admin-1 (propia cuenta con MFA activo)
    const badgeAdmin = filas[0].querySelector('[data-testid="personal-mfa-badge"]') as HTMLElement;
    expect(badgeAdmin.dataset['mfaEstado']).toBe('ACTIVO');
    expect(badgeAdmin.textContent).toContain('MFA activo');
    expect(filas[0].textContent).toContain('Tu cuenta');
    expect(filas[0].querySelector('[data-testid="btn-editar-personal"]')).toBeNull();
    expect(filas[0].querySelector('[data-testid="btn-baja-personal"]')).toBeNull();
    expect(filas[0].querySelector('[data-testid="btn-reset-mfa-personal"]')).toBeNull();

    // bib-2 (MFA activo con fecha)
    const badgeLaura = filas[1].querySelector('[data-testid="personal-mfa-badge"]') as HTMLElement;
    expect(badgeLaura.dataset['mfaEstado']).toBe('ACTIVO');
    expect(badgeLaura.textContent).toContain('MFA activo');
    expect(badgeLaura.textContent).toContain('2026');
    expect(filas[1].querySelector('[data-testid="btn-editar-personal"]')).not.toBeNull();
    expect(filas[1].querySelector('[data-testid="btn-baja-personal"]')).not.toBeNull();
    expect(filas[1].querySelector('[data-testid="btn-reset-mfa-personal"]')).not.toBeNull();

    // bib-3 (Sin MFA, botón Reiniciar MFA oculto y Dar de baja deshabilitado por INACTIVO)
    const badgeCarlos = filas[2].querySelector('[data-testid="personal-mfa-badge"]') as HTMLElement;
    expect(badgeCarlos.dataset['mfaEstado']).toBe('SIN_MFA');
    expect(badgeCarlos.textContent).toContain('Sin MFA');
    expect(filas[2].querySelector('[data-testid="btn-reset-mfa-personal"]')).toBeNull();
    const btnBajaInactivo = filas[2].querySelector(
      '[data-testid="btn-baja-personal"]',
    ) as HTMLButtonElement;
    expect(btnBajaInactivo.disabled).toBe(true);

    // bib-4 (Bloqueado hasta HH:mm y botón Reiniciar MFA visible)
    const badgeElena = filas[3].querySelector('[data-testid="personal-mfa-badge"]') as HTMLElement;
    expect(badgeElena.dataset['mfaEstado']).toBe('BLOQUEADO');
    expect(badgeElena.textContent).toMatch(/Bloqueado hasta \d{2}:\d{2}/);
    expect(filas[3].querySelector('[data-testid="btn-reset-mfa-personal"]')).not.toBeNull();
  });

  it('valida campos obligatorios y contraseña débil, y alterna la visibilidad de contraseña', async () => {
    (el().querySelector('[data-testid="btn-nuevo-personal"]') as HTMLButtonElement).click();
    await estabilizar();

    const btnGuardar = document.body.querySelector(
      '[data-testid="btn-guardar-personal"]',
    ) as HTMLButtonElement;
    btnGuardar.click();
    await estabilizar();

    expect(invoke).not.toHaveBeenCalledWith(crearPersonal, expect.anything());
    expect(
      document.body.querySelector('[data-error="matriculaOIdentificador"]')?.textContent,
    ).toContain('obligatorio');
    expect(document.body.querySelector('[data-error="password"]')?.textContent).toContain(
      'obligatorio',
    );

    const inputPassword = escribirInput('#personal-password', 'debil');
    expect(inputPassword.type).toBe('password');

    const btnToggle = document.body.querySelector(
      '[data-testid="btn-toggle-password-personal"]',
    ) as HTMLButtonElement;
    btnToggle.click();
    await estabilizar();
    expect(inputPassword.type).toBe('text');
    expect(btnToggle.getAttribute('aria-label')).toBe('Ocultar contraseña');

    // Al cerrar y volver a abrir debe restablecer la visibilidad oculta
    const btnCancelar = [...document.body.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Cancelar'),
    ) as HTMLButtonElement;
    btnCancelar.click();
    await estabilizar();

    (el().querySelector('[data-testid="btn-nuevo-personal"]') as HTMLButtonElement).click();
    await estabilizar();
    expect((document.body.querySelector('#personal-password') as HTMLInputElement).type).toBe(
      'password',
    );
  });

  it('da de alta un nuevo bibliotecario, emite cambioPersonal, muestra toast y recarga la lista', async () => {
    const mensajes = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(mensajes, 'add');
    const emitidoSpy = vi.fn();
    fixture.componentInstance.cambioPersonal.subscribe(emitidoSpy);

    (el().querySelector('[data-testid="btn-nuevo-personal"]') as HTMLButtonElement).click();
    await estabilizar();

    escribirInput('#personal-matricula', 'BIB-099');
    escribirInput('#personal-nombre', 'Sofía');
    escribirInput('#personal-apellidos', 'Núñez Pérez');
    escribirInput('#personal-email', 'sofia@bibliotk.utt.edu.mx');
    escribirInput('#personal-telefono', '8715551234');
    escribirInput('#personal-area', 'Archivo');
    escribirInput('#personal-password', 'ClaveSegura1!');
    await estabilizar();

    (
      document.body.querySelector('[data-testid="btn-guardar-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(crearPersonal, {
      body: {
        matriculaOIdentificador: 'BIB-099',
        nombre: 'Sofía',
        apellidos: 'Núñez Pérez',
        email: 'sofia@bibliotk.utt.edu.mx',
        password: 'ClaveSegura1!',
        rol: 'BIBLIOTECARIO',
        telefono: '8715551234',
        carreraOArea: 'Archivo',
      },
    });
    expect(emitidoSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Personal registrado',
      }),
    );
    expect(el().querySelectorAll('[data-testid="personal-admin-item"]')).toHaveLength(5);
  });

  it('muestra errores 409 y 400 junto al campo correspondiente y los limpia al editar', async () => {
    (el().querySelector('[data-testid="btn-nuevo-personal"]') as HTMLButtonElement).click();
    await estabilizar();

    escribirInput('#personal-matricula', 'BIB-002');
    escribirInput('#personal-nombre', 'Sofía');
    escribirInput('#personal-apellidos', 'Núñez');
    escribirInput('#personal-email', 'duplicado@bibliotk.utt.edu.mx');
    escribirInput('#personal-password', 'ClaveSegura1!');
    await estabilizar();

    // Error 409 por correo duplicado
    invoke.mockImplementationOnce(() =>
      Promise.reject({
        status: 409,
        error: {
          message:
            'Ya existe una cuenta registrada con el correo electrónico duplicado@bibliotk.utt.edu.mx.',
        },
      }),
    );

    (
      document.body.querySelector('[data-testid="btn-guardar-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(document.body.querySelector('[data-error="email"]')?.textContent).toContain(
      'correo electrónico',
    );

    // Al editar el correo desaparece el error del servidor
    escribirInput('#personal-email', 'nuevo@bibliotk.utt.edu.mx');
    await estabilizar();
    expect(document.body.querySelector('[data-error="email"]')).toBeNull();

    // Error 409 por matrícula duplicada
    invoke.mockImplementationOnce(() =>
      Promise.reject({
        status: 409,
        error: {
          message: 'Ya existe una cuenta registrada con el identificador BIB-002.',
        },
      }),
    );

    (
      document.body.querySelector('[data-testid="btn-guardar-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(
      document.body.querySelector('[data-error="matriculaOIdentificador"]')?.textContent,
    ).toContain('BIB-002');

    // Error 400 múltiple mapeado por campo
    invoke.mockImplementationOnce(() =>
      Promise.reject({
        status: 400,
        error: {
          message: ['El teléfono tiene un formato inválido.'],
        },
      }),
    );

    (
      document.body.querySelector('[data-testid="btn-guardar-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(document.body.querySelector('[data-error="telefono"]')?.textContent).toContain(
      'teléfono',
    );
  });

  it('edita rol y estado de otro miembro sin exigir contraseña y recarga la lista', async () => {
    const filaLaura = el().querySelectorAll('[data-testid="personal-admin-item"]')[1];
    (filaLaura.querySelector('[data-testid="btn-editar-personal"]') as HTMLButtonElement).click();
    await estabilizar();

    cambiarSelect('#personal-rol', 'ADMIN');
    cambiarSelect('#personal-estado', 'SUSPENDIDO');
    await estabilizar();

    escribirInput('#personal-motivo', 'Permiso temporal');
    await estabilizar();

    (
      document.body.querySelector('[data-testid="btn-guardar-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(actualizarPersonal, {
      id: 'bib-2',
      body: {
        matriculaOIdentificador: 'BIB-002',
        nombre: 'Laura',
        apellidos: 'Mendoza',
        email: 'biblio@bibliotk.utt.edu.mx',
        rol: 'ADMIN',
        estado: 'SUSPENDIDO',
        telefono: '8711234567',
        carreraOArea: 'Circulación',
        motivoRechazoOSuspension: 'Permiso temporal',
      },
    });
    expect(el().querySelectorAll('[data-testid="personal-admin-item"]')[1].textContent).toContain(
      'SUSPENDIDO',
    );
  });

  it('permite dar de baja a otro miembro tras confirmación e ignora cancelación MFA', async () => {
    const mensajes = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(mensajes, 'add');

    const filaLaura = el().querySelectorAll('[data-testid="personal-admin-item"]')[1];
    const btnBaja = filaLaura.querySelector(
      '[data-testid="btn-baja-personal"]',
    ) as HTMLButtonElement;

    // Primero simula cancelación del step-up MFA
    invoke.mockImplementationOnce(() => Promise.reject(new MfaCanceladoError()));
    btnBaja.click();
    await estabilizar();

    (
      document.body.querySelector(
        '[data-testid="btn-confirmar-baja-personal"]',
      ) as HTMLButtonElement
    ).click();
    await estabilizar();
    expect(toastSpy).not.toHaveBeenCalled();

    // Luego confirma con éxito
    (
      document.body.querySelector(
        '[data-testid="btn-confirmar-baja-personal"]',
      ) as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(darDeBajaPersonal, { id: 'bib-2' });
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Personal dado de baja',
      }),
    );
  });

  it('reinicia MFA explicando consecuencias, actualiza la insignia a "Sin MFA" sin recargar y permite copiar instrucciones', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const llamadasListarAntes = invoke.mock.calls.filter(([fn]) => fn === listarPersonal).length;

    const filaLaura = el().querySelectorAll('[data-testid="personal-admin-item"]')[1];
    (
      filaLaura.querySelector('[data-testid="btn-reset-mfa-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(document.body.textContent).toContain('app autenticadora');
    expect(document.body.textContent).toContain('códigos de respaldo');

    (
      document.body.querySelector('[data-testid="btn-confirmar-reset-mfa"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(mfaResetUsuario, { id: 'bib-2' });
    // Actualiza localmente sin volver a llamar listarPersonal
    expect(invoke.mock.calls.filter(([fn]) => fn === listarPersonal)).toHaveLength(
      llamadasListarAntes,
    );

    // La insignia cambia a Sin MFA y el botón Reiniciar MFA desaparece
    const filaLauraActualizada = el().querySelectorAll('[data-testid="personal-admin-item"]')[1];
    const badgeActualizado = filaLauraActualizada.querySelector(
      '[data-testid="personal-mfa-badge"]',
    ) as HTMLElement;
    expect(badgeActualizado.dataset['mfaEstado']).toBe('SIN_MFA');
    expect(badgeActualizado.textContent).toContain('Sin MFA');
    expect(filaLauraActualizada.querySelector('[data-testid="btn-reset-mfa-personal"]')).toBeNull();

    // Muestra instrucciones post-reinicio y botón copiar
    const textoInstrucciones = document.body.querySelector(
      '[data-testid="instrucciones-post-reset-mfa"]',
    );
    expect(textoInstrucciones?.textContent).toContain(INSTRUCCIONES_POST_RESET_MFA);

    const btnCopiar = document.body.querySelector(
      '[data-testid="btn-copiar-instrucciones-mfa"]',
    ) as HTMLButtonElement;
    btnCopiar.click();
    await estabilizar();

    expect(writeText).toHaveBeenCalledWith(INSTRUCCIONES_POST_RESET_MFA);
    expect(btnCopiar.textContent).toContain('Copiado');

    (
      document.body.querySelector('[data-testid="btn-cerrar-post-reset-mfa"]') as HTMLButtonElement
    ).click();
    await estabilizar();
    expect(document.body.querySelector('[data-testid="instrucciones-post-reset-mfa"]')).toBeNull();
  });

  it('reinicia MFA de un miembro bloqueado y limpia su insignia de bloqueo sin recargar', async () => {
    const filaElena = el().querySelectorAll('[data-testid="personal-admin-item"]')[3];
    (
      filaElena.querySelector('[data-testid="btn-reset-mfa-personal"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    (
      document.body.querySelector('[data-testid="btn-confirmar-reset-mfa"]') as HTMLButtonElement
    ).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(mfaResetUsuario, { id: 'bib-4' });
    const filaElenaActualizada = el().querySelectorAll('[data-testid="personal-admin-item"]')[3];
    const badgeElena = filaElenaActualizada.querySelector(
      '[data-testid="personal-mfa-badge"]',
    ) as HTMLElement;
    expect(badgeElena.dataset['mfaEstado']).toBe('SIN_MFA');
    expect(badgeElena.textContent).toContain('Sin MFA');
    expect(filaElenaActualizada.querySelector('[data-testid="btn-reset-mfa-personal"]')).toBeNull();
  });
});
