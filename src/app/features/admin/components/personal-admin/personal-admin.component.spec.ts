import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { mfaResetUsuario } from '../../../../core/api/fn/auth-mfa/mfa-reset-usuario';
import { actualizarPersonal } from '../../../../core/api/fn/usuarios/actualizar-personal';
import { crearPersonal } from '../../../../core/api/fn/usuarios/crear-personal';
import { darDeBajaPersonal } from '../../../../core/api/fn/usuarios/dar-de-baja-personal';
import { listarPersonal } from '../../../../core/api/fn/usuarios/listar-personal';
import type { UsuarioPublicoDto } from '../../../../core/api/models/usuario-publico-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { MfaCanceladoError } from '../../../../core/services/api-error.util';
import { crearUsuario } from '../../../usuarios/testing/usuarios.fixture';
import { PersonalAdminComponent } from './personal-admin.component';

describe('PersonalAdminComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<PersonalAdminComponent>;
  let listaPersonal: UsuarioPublicoDto[];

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
    listaPersonal = [
      crearUsuario({
        id: 'admin-1',
        nombre: 'Ada',
        apellidos: 'Admin',
        matriculaOIdentificador: 'ADM-001',
        email: 'admin@bibliotk.utt.edu.mx',
        rol: 'ADMIN',
        estado: 'ACTIVO',
        carreraOArea: 'Dirección',
      }),
      crearUsuario({
        id: 'bib-2',
        nombre: 'Laura',
        apellidos: 'Mendoza',
        matriculaOIdentificador: 'BIB-002',
        email: 'biblio@bibliotk.utt.edu.mx',
        rol: 'BIBLIOTECARIO',
        estado: 'ACTIVO',
        carreraOArea: 'Circulación',
      }),
      crearUsuario({
        id: 'bib-3',
        nombre: 'Carlos',
        apellidos: 'Rojas',
        matriculaOIdentificador: 'BIB-003',
        email: 'carlos@bibliotk.utt.edu.mx',
        rol: 'BIBLIOTECARIO',
        estado: 'INACTIVO',
        carreraOArea: null,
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
        const creado = crearUsuario({
          id: 'bib-nuevo',
          matriculaOIdentificador: String(body['matriculaOIdentificador']),
          nombre: String(body['nombre']),
          apellidos: String(body['apellidos']),
          email: String(body['email']),
          rol: body['rol'] as UsuarioPublicoDto['rol'],
          estado: 'ACTIVO',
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
        return Promise.resolve(undefined);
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

  afterEach(() => fixture.destroy());

  it('lista el personal y oculta Editar, Dar de baja y Reiniciar MFA sobre la propia cuenta', () => {
    const filas = el().querySelectorAll('[data-testid="personal-admin-item"]');
    expect(filas).toHaveLength(3);

    expect(filas[0].textContent).toContain('Tu cuenta');
    expect(filas[0].querySelector('[data-testid="btn-editar-personal"]')).toBeNull();
    expect(filas[0].querySelector('[data-testid="btn-baja-personal"]')).toBeNull();
    expect(filas[0].querySelector('[data-testid="btn-reset-mfa-personal"]')).toBeNull();

    expect(filas[1].textContent).toContain('Laura Mendoza');
    expect(filas[1].querySelector('[data-testid="btn-editar-personal"]')).not.toBeNull();
    expect(filas[1].querySelector('[data-testid="btn-baja-personal"]')).not.toBeNull();
    expect(filas[1].querySelector('[data-testid="btn-reset-mfa-personal"]')).not.toBeNull();

    const btnBajaInactivo = filas[2].querySelector(
      '[data-testid="btn-baja-personal"]',
    ) as HTMLButtonElement;
    expect(btnBajaInactivo.disabled).toBe(true);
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
    expect(el().querySelectorAll('[data-testid="personal-admin-item"]')).toHaveLength(4);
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
});
