import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { dictaminarUsuario } from '../../../../core/api/fn/usuarios/dictaminar-usuario';
import { listarUsuarios } from '../../../../core/api/fn/usuarios/listar-usuarios';
import { obtenerKpisUsuarios } from '../../../../core/api/fn/usuarios/obtener-kpis-usuarios';
import type { UsuarioConCredencialDto } from '../../../../core/api/models/usuario-con-credencial-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { ConnectivityObserverService } from '../../../../core/services/connectivity-observer.service';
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
});
