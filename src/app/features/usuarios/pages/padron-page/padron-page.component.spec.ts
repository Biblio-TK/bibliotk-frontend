import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { subirArchivoStorage } from '../../../../core/api/fn/almacenamiento/subir-archivo-storage';
import { actualizarFotografiaUsuario } from '../../../../core/api/fn/usuarios/actualizar-fotografia-usuario';
import { actualizarAlumno } from '../../../../core/api/fn/usuarios/actualizar-alumno';
import { crearAlumno } from '../../../../core/api/fn/usuarios/crear-alumno';
import { dictaminarUsuario } from '../../../../core/api/fn/usuarios/dictaminar-usuario';
import { listarUsuarios } from '../../../../core/api/fn/usuarios/listar-usuarios';
import { obtenerKpisUsuarios } from '../../../../core/api/fn/usuarios/obtener-kpis-usuarios';
import type { UsuarioConCredencialDto } from '../../../../core/api/models/usuario-con-credencial-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { ConnectivityObserverService } from '../../../../core/services/connectivity-observer.service';
import { CapturaFotoComponent } from '../../../../shared/components/captura-foto/captura-foto.component';
import { hoyLocal } from '../../../../shared/validators/usuario.validators';
import { PadronUsuariosService } from '../../services/padron-usuarios.service';
import { crearUsuario } from '../../testing/usuarios.fixture';
import { MENSAJE_SIN_CONEXION, PadronPageComponent } from './padron-page.component';

describe('PadronPageComponent: dictamen', () => {
  const invoke = vi.fn();
  const isOnline = signal(true);
  let fixture: ComponentFixture<PadronPageComponent>;
  let usuarios: UsuarioConCredencialDto[] = [];

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const boton = (nombre: string, raiz: ParentNode = document.body): HTMLButtonElement => {
    const encontrado = [...raiz.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(nombre),
    );
    if (!encontrado) {
      throw new Error(`No existe el botón ${nombre}`);
    }
    return encontrado;
  };
  const botones = (): string[] =>
    [...document.body.querySelectorAll('[data-testid="acciones-dictamen"] button')].map((b) =>
      (b.textContent ?? '').trim(),
    );
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const abrirFila = async (indice: number): Promise<void> => {
    (el().querySelectorAll('tbody tr')[indice] as HTMLElement).click();
    await estabilizar();
  };

  beforeEach(async () => {
    usuarios = [
      crearUsuario(),
      crearUsuario({ id: 'u2', nombre: 'Ana', estado: 'ACTIVO' }),
      crearUsuario({
        id: 'u3',
        nombre: 'Luis',
        estado: 'SUSPENDIDO',
        motivoRechazoOSuspension: 'Adeudo',
      }),
      crearUsuario({
        id: 'u4',
        nombre: 'Rosa',
        estado: 'RECHAZADO',
        motivoRechazoOSuspension: 'Datos falsos',
      }),
    ];
    isOnline.set(true);
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === listarUsuarios) {
        return Promise.resolve({
          data: usuarios,
          meta: { page: 1, limit: 10, totalItems: usuarios.length, totalPages: 1 },
        });
      }
      if (fn === obtenerKpisUsuarios) {
        return Promise.resolve({
          totalUsuarios: 4,
          usuariosSolventes: 4,
          porcentajeSolvencia: 100,
          conMora: 0,
          montoMoraTotal: 0,
          credencialesEmitidas: 1,
          credencialesPendientes: 3,
        });
      }
      return Promise.resolve({ usuario: crearUsuario({ estado: 'ACTIVO' }), credencialQr: null });
    });
    TestBed.configureTestingModule({
      imports: [PadronPageComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'personal-1' }) } },
        { provide: ConnectivityObserverService, useValue: { isOnline } },
      ],
    });
    TestBed.inject(PadronUsuariosService).estado.set(null);
    fixture = TestBed.createComponent(PadronPageComponent);
    await estabilizar();
  });

  afterEach(() => fixture.destroy());

  it('filtra por estado', async () => {
    boton('Pendientes', el()).click();
    await estabilizar();

    expect(invoke).toHaveBeenLastCalledWith(
      listarUsuarios,
      expect.objectContaining({ estado: 'PENDIENTE', page: 1 }),
    );
  });

  it('muestra una cuenta rechazada como rechazada', () => {
    const fila = el().querySelectorAll('tbody tr')[3].textContent ?? '';

    expect(fila).toContain('Rechazado');
    expect(fila).not.toContain('Activo / Solvente');
  });

  it.each([
    [0, ['Aprobar', 'Rechazar']],
    [1, ['Suspender']],
    [2, ['Reactivar']],
    [3, ['Reactivar']],
  ])('ofrece las acciones según el estado (fila %i)', async (indice, esperadas) => {
    await abrirFila(indice);

    expect(botones()).toEqual(esperadas);
  });

  it('aprueba y recarga la lista y los indicadores', async () => {
    await abrirFila(0);
    const antes = invoke.mock.calls.length;
    boton('Aprobar').click();
    await estabilizar();
    boton('Confirmar aprobación').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(dictaminarUsuario, {
      id: 'u-solicitud',
      body: { nuevoEstado: 'ACTIVO' },
    });
    const despues = invoke.mock.calls.slice(antes).map(([fn]) => fn);
    expect(despues).toContain(listarUsuarios);
    expect(despues).toContain(obtenerKpisUsuarios);
  });

  describe('sin conexión', () => {
    const avisos = (): string => document.body.textContent ?? '';
    const desconectar = async (): Promise<void> => {
      isOnline.set(false);
      await estabilizar();
    };

    it('muestra un aviso de que la gestión de usuarios requiere conexión', async () => {
      expect(el().querySelector('[data-testid="aviso-sin-conexion"]')).toBeNull();

      await desconectar();

      const aviso = el().querySelector('[data-testid="aviso-sin-conexion"]');
      expect(aviso?.textContent).toContain(MENSAJE_SIN_CONEXION);
    });

    it('deshabilita el alta y no abre el formulario con F4', async () => {
      const toast = vi.spyOn(TestBed.inject(MessageService), 'add');
      await desconectar();

      expect(boton('Nuevo Usuario', el()).disabled).toBe(true);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4' }));
      await estabilizar();

      expect(avisos()).not.toContain('Registrar Alumno');
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'warn', detail: MENSAJE_SIN_CONEXION }),
      );
    });

    it('deshabilita dictamen, edición, baja y regeneración del carnet', async () => {
      await abrirFila(1);
      await desconectar();

      const dictamen = [
        ...document.body.querySelectorAll<HTMLButtonElement>(
          '[data-testid="acciones-dictamen"] button',
        ),
      ];
      expect(dictamen.length).toBeGreaterThan(0);
      expect(dictamen.every((b) => b.disabled)).toBe(true);
      expect(boton('Editar datos').disabled).toBe(true);
      expect(boton('Dar de baja').disabled).toBe(true);
      expect(boton('Regenerar QR').disabled).toBe(true);
    });

    it('vuelve a habilitar las acciones al recuperar la conexión', async () => {
      await desconectar();
      isOnline.set(true);
      await estabilizar();

      expect(boton('Nuevo Usuario', el()).disabled).toBe(false);
      expect(el().querySelector('[data-testid="aviso-sin-conexion"]')).toBeNull();
    });
  });

  describe('modal del carnet', () => {
    const carnetAbierto = (): boolean =>
      document.body.querySelector('[data-testid="cerrar-carnet"]') !== null;

    it('se cierra con el botón visible de cerrar', async () => {
      await abrirFila(1);
      expect(carnetAbierto()).toBe(true);

      const cerrar = document.body.querySelector<HTMLButtonElement>(
        '[data-testid="cerrar-carnet"]',
      );
      expect(cerrar?.getAttribute('aria-label')).toBe('Cerrar');
      cerrar?.click();
      await estabilizar();

      expect(carnetAbierto()).toBe(false);
    });

    it('se cierra al hacer clic fuera del cuadro', async () => {
      await abrirFila(1);
      const mascara = document.body.querySelector<HTMLElement>('.p-dialog-mask');
      expect(mascara).not.toBeNull();

      mascara?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await estabilizar();

      expect(carnetAbierto()).toBe(false);
    });
  });

  describe('validaciones del formulario de alumno', () => {
    const campo = (id: string): HTMLInputElement => {
      const encontrado = document.body.querySelector<HTMLInputElement>(`#${id}`);
      if (!encontrado) {
        throw new Error(`No existe el campo ${id}`);
      }
      return encontrado;
    };
    const escribir = (id: string, valor: string): void => {
      const input = campo(id);
      input.value = valor;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
    };
    const error = (nombre: string): string | null =>
      document.body.querySelector(`[data-error="${nombre}"]`)?.textContent?.trim() ?? null;
    const guardar = async (): Promise<void> => {
      document.body.querySelector('form')?.dispatchEvent(new Event('submit'));
      await estabilizar();
    };
    const llamadas = (fn: unknown): unknown[][] => invoke.mock.calls.filter(([f]) => f === fn);
    const abrirAlta = async (): Promise<void> => {
      boton('Nuevo Usuario', el()).click();
      await estabilizar();
      escribir('matricula', '20269999');
      escribir('nombre', 'Pedro');
      escribir('apellidos', 'López');
      escribir('email', 'pedro@ejemplo.test');
      await estabilizar();
    };
    const abrirEdicionDe = async (indice: number): Promise<void> => {
      await abrirFila(indice);
      boton('Editar datos').click();
      await estabilizar();
    };

    it('exige contraseña al crear un usuario', async () => {
      await abrirAlta();
      await guardar();

      expect(error('password')).toContain('obligatoria');
      expect(llamadas(crearAlumno)).toHaveLength(0);
    });

    it('rechaza al crear una contraseña que no cumple la política robusta', async () => {
      await abrirAlta();
      escribir('password', 'clavesegura1');
      await guardar();

      expect(error('password')).toContain('no cumple');
      expect(
        document.body.querySelector('[data-requisito="mayuscula"]')?.getAttribute('data-cumple'),
      ).toBe('false');
      expect(llamadas(crearAlumno)).toHaveLength(0);
    });

    it('crea el usuario con contraseña robusta y vigencia de hoy al final del día local', async () => {
      await abrirAlta();
      escribir('password', 'ClaveSegura1!');
      escribir('vigencia', hoyLocal());
      await guardar();

      const [[, { body }]] = llamadas(crearAlumno) as [
        [unknown, { body: Record<string, unknown> }],
      ];
      expect(body['password']).toBe('ClaveSegura1!');
      const [anio, mes, dia] = hoyLocal().split('-').map(Number);
      expect(body['fechaExpiracionCredencial']).toBe(
        new Date(anio, mes - 1, dia, 23, 59, 59).toISOString(),
      );
    });

    it('al editar permite dejar la contraseña vacía y no la envía', async () => {
      await abrirEdicionDe(1);
      await guardar();

      const [[, params]] = llamadas(actualizarAlumno) as [
        [unknown, { body: Record<string, unknown> }],
      ];
      expect(params.body).not.toHaveProperty('password');
    });

    it('al editar rechaza una contraseña escrita que no es robusta', async () => {
      await abrirEdicionDe(1);
      escribir('password', 'corta');
      await guardar();

      expect(error('password')).toContain('no cumple');
      expect(llamadas(actualizarAlumno)).toHaveLength(0);
    });

    it('permite alternar la visibilidad de la contraseña y la reinicia al cerrar y reabrir el diálogo', async () => {
      await abrirAlta();

      const btnVer = document.body.querySelector<HTMLButtonElement>(
        'button[aria-label="Ver contraseña"]',
      );
      expect(btnVer).not.toBeNull();
      expect(campo('password').type).toBe('password');

      btnVer!.click();
      await estabilizar();

      expect(campo('password').type).toBe('text');
      expect(
        document.body.querySelector<HTMLButtonElement>('button[aria-label="Ocultar contraseña"]'),
      ).not.toBeNull();

      boton('Cancelar').click();
      await estabilizar();

      await abrirAlta();
      const btnReabierto = document.body.querySelector<HTMLButtonElement>(
        'button[aria-label="Ver contraseña"]',
      );
      expect(campo('password').type).toBe('password');
      expect(btnReabierto).not.toBeNull();

      btnReabierto!.click();
      await estabilizar();
      expect(campo('password').type).toBe('text');

      boton('Cancelar').click();
      await estabilizar();

      await abrirEdicionDe(1);
      expect(campo('password').type).toBe('password');
      expect(
        document.body.querySelector<HTMLButtonElement>('button[aria-label="Ver contraseña"]'),
      ).not.toBeNull();
    });

    it('limita los libros a 0..10 y los días a 1..30', async () => {
      await abrirAlta();
      expect(campo('limite').getAttribute('min')).toBe('0');
      expect(campo('limite').getAttribute('max')).toBe('10');
      expect(campo('dias').getAttribute('min')).toBe('1');
      expect(campo('dias').getAttribute('max')).toBe('30');

      escribir('password', 'ClaveSegura1!');
      escribir('limite', '11');
      escribir('dias', '31');
      await guardar();
      expect(error('limiteLibros')).toContain('entre 0 y 10');
      expect(error('diasPrestamo')).toContain('entre 1 y 30');
      expect(llamadas(crearAlumno)).toHaveLength(0);

      escribir('limite', '-1');
      escribir('dias', '0');
      await estabilizar();
      expect(error('limiteLibros')).not.toBeNull();
      expect(error('diasPrestamo')).not.toBeNull();

      escribir('limite', '10');
      escribir('dias', '30');
      await guardar();
      expect(llamadas(crearAlumno)).toHaveLength(1);
    });

    it('no permite una vigencia en el pasado', async () => {
      await abrirAlta();
      expect(campo('vigencia').getAttribute('min')).toBe(hoyLocal());

      escribir('password', 'ClaveSegura1!');
      escribir('vigencia', '2020-01-01');
      await guardar();

      expect(error('fechaExpiracionCredencial')).toContain('fecha pasada');
      expect(llamadas(crearAlumno)).toHaveLength(0);
    });

    describe('fotografía con cámara', () => {
      const foto = new File(['jpeg'], 'foto-1.jpg', { type: 'image/jpeg' });
      const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
      const revokeObjectURL = vi.fn();
      const orden = (): unknown[] =>
        invoke.mock.calls
          .map(([fn]) => fn)
          .filter((fn) =>
            [
              subirArchivoStorage,
              crearAlumno,
              actualizarAlumno,
              actualizarFotografiaUsuario,
            ].includes(fn as never),
          );
      const tomarFoto = async (): Promise<void> => {
        document.body
          .querySelector<HTMLButtonElement>('[data-testid="padron-tomar-foto"]')!
          .click();
        await estabilizar();
        const captura = fixture.debugElement.query(By.directive(CapturaFotoComponent));
        expect(captura).not.toBeNull();
        (captura.componentInstance as CapturaFotoComponent).capturada.emit(foto);
        await estabilizar();
      };

      beforeEach(() => {
        URL.createObjectURL = vi.fn(() => 'blob:captura');
        URL.revokeObjectURL = revokeObjectURL;
        revokeObjectURL.mockClear();
        const base = invoke.getMockImplementation()!;
        invoke.mockImplementation((fn: unknown, params: unknown) =>
          fn === subirArchivoStorage
            ? Promise.resolve({
                url: '/uploads/usuarios/nueva.jpg',
                key: 'k',
                mimeType: 'image/jpeg',
                size: 4,
              })
            : base(fn, params),
        );
      });

      afterEach(() => {
        URL.createObjectURL = original.create;
        URL.revokeObjectURL = original.revoke;
      });

      it('al crear sube la captura a storage y da de alta con la URL devuelta', async () => {
        await abrirAlta();
        escribir('password', 'ClaveSegura1!');
        await tomarFoto();

        expect(fixture.debugElement.query(By.directive(CapturaFotoComponent))).toBeNull();
        expect(
          document.body.querySelector('[data-testid="padron-foto-previa"]')?.getAttribute('src'),
        ).toBe('blob:captura');

        await guardar();

        expect(llamadas(subirArchivoStorage)).toEqual([
          [subirArchivoStorage, { carpeta: 'usuarios', body: { file: foto } }],
        ]);
        const [[, { body }]] = llamadas(crearAlumno) as [
          [unknown, { body: Record<string, unknown> }],
        ];
        expect(body['fotografiaUrl']).toBe('/uploads/usuarios/nueva.jpg');
        expect(orden()).toEqual([subirArchivoStorage, crearAlumno]);
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:captura');
      });

      it('al editar guarda los datos y después reemplaza la fotografía', async () => {
        await abrirEdicionDe(1);
        await tomarFoto();
        await guardar();

        expect(llamadas(actualizarFotografiaUsuario)).toEqual([
          [actualizarFotografiaUsuario, { id: 'u2', body: { foto } }],
        ]);
        expect(orden()).toEqual([actualizarAlumno, actualizarFotografiaUsuario]);
      });

      it('si la fotografía falla al editar avisa que los datos sí se guardaron', async () => {
        const add = vi.spyOn(TestBed.inject(MessageService), 'add');
        const base = invoke.getMockImplementation()!;
        invoke.mockImplementation((fn: unknown, params: unknown) =>
          fn === actualizarFotografiaUsuario
            ? Promise.reject(new Error('falló'))
            : base(fn, params),
        );
        await abrirEdicionDe(1);
        await tomarFoto();
        await guardar();

        expect(add).toHaveBeenCalledWith(
          expect.objectContaining({ severity: 'warn', summary: 'Fotografía no actualizada' }),
        );
        expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      });

      it('descartar la captura vuelve a la URL y no sube nada', async () => {
        await abrirAlta();
        escribir('password', 'ClaveSegura1!');
        await tomarFoto();
        document.body
          .querySelector<HTMLButtonElement>('[data-testid="padron-descartar-foto"]')!
          .click();
        await estabilizar();

        expect(campo('fotografia')).toBeTruthy();
        await guardar();

        expect(llamadas(subirArchivoStorage)).toHaveLength(0);
        expect(llamadas(crearAlumno)).toHaveLength(1);
      });
    });
  });
});
