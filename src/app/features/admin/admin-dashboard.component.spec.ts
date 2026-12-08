import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { listarSesiones } from '../../core/api/fn/auth/listar-sesiones';
import { obtenerPreguntaSeguridad } from '../../core/api/fn/auth/obtener-pregunta-seguridad';
import { mfaEstado } from '../../core/api/fn/auth-mfa/mfa-estado';
import { mfaResetUsuario } from '../../core/api/fn/auth-mfa/mfa-reset-usuario';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { listarConfiguracionMultas } from '../../core/api/fn/multas/listar-configuracion-multas';
import { listarMultas } from '../../core/api/fn/multas/listar-multas';
import { dictaminarUsuario } from '../../core/api/fn/usuarios/dictaminar-usuario';
import { listarPersonal } from '../../core/api/fn/usuarios/listar-personal';
import { listarUsuarios } from '../../core/api/fn/usuarios/listar-usuarios';
import { obtenerKpisUsuarios } from '../../core/api/fn/usuarios/obtener-kpis-usuarios';
import { AuthService } from '../../core/auth/auth.service';
import { MfaCanceladoError } from '../../core/services/api-error.util';
import { crearMultaAdmin, paginaMultas } from '../multas/testing/multas.fixture';
import { crearUsuario } from '../usuarios/testing/usuarios.fixture';
import { AdminDashboardComponent } from './admin-dashboard.component';

describe('AdminDashboardComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<AdminDashboardComponent>;
  let pendientes = Array.from({ length: 7 }, (_, i) =>
    crearUsuario({ id: `s${i}`, nombre: `Solicitante${i}` }),
  );
  const personalMock = [
    {
      ...crearUsuario({
        id: 'admin-1',
        nombre: 'Ada',
        apellidos: 'Admin',
        matriculaOIdentificador: 'ADM-001',
        email: 'admin@bibliotk.utt.edu.mx',
        rol: 'ADMIN',
        estado: 'ACTIVO',
      }),
      mfa: {
        habilitado: true,
        bloqueadoHasta: null,
        fechaActivacion: '2026-11-15T18:30:00.000Z',
      },
    },
    {
      ...crearUsuario({
        id: 'bib-2',
        nombre: 'Laura',
        apellidos: 'Mendoza',
        matriculaOIdentificador: 'BIB-002',
        email: 'biblio@bibliotk.utt.edu.mx',
        rol: 'BIBLIOTECARIO',
        estado: 'ACTIVO',
      }),
      mfa: {
        habilitado: true,
        bloqueadoHasta: null,
        fechaActivacion: '2026-11-20T12:00:00.000Z',
      },
    },
  ];

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (selector: string): string =>
    (el().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ');
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 4; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  beforeEach(async () => {
    pendientes = Array.from({ length: 7 }, (_, i) =>
      crearUsuario({ id: `s${i}`, nombre: `Solicitante${i}` }),
    );
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown, params?: { estado?: string; limit?: number }) => {
      if (fn === obtenerKpisUsuarios) {
        return Promise.resolve({
          totalUsuarios: 1234,
          usuariosSolventes: 1200,
          porcentajeSolvencia: 97.2,
          conMora: 34,
          montoMoraTotal: 500,
          credencialesEmitidas: 1200,
          credencialesPendientes: 34,
        });
      }
      if (fn === listarUsuarios) {
        const lote = pendientes.slice(0, params?.limit ?? 10);
        return Promise.resolve({
          data: lote,
          meta: {
            page: 1,
            limit: params?.limit ?? 10,
            totalItems: pendientes.length,
            totalPages: 1,
          },
        });
      }
      if (fn === listarPersonal) {
        return Promise.resolve({
          data: personalMock,
          meta: { page: 1, limit: 20, totalItems: personalMock.length, totalPages: 1 },
        });
      }
      if (fn === mfaEstado) {
        return Promise.resolve({
          habilitado: true,
          obligatorio: true,
          aplicaARol: true,
          fechaActivacion: '2026-12-03T18:00:00.000Z',
          codigosRespaldoRestantes: 8,
        });
      }
      if (fn === mfaResetUsuario) {
        return Promise.resolve(undefined);
      }
      if (fn === listarSesiones) {
        return Promise.resolve([]);
      }
      if (fn === obtenerPreguntaSeguridad) {
        return Promise.resolve({ configurada: false, pregunta: null, catalogo: [] });
      }
      if (fn === getBooksInventory) {
        return Promise.resolve({
          data: [],
          meta: { page: 1, limit: 1, totalItems: 345, totalPages: 345 },
        });
      }
      if (fn === listarMultas) {
        const ahora = new Date();
        return Promise.resolve(
          params?.estado === 'PAGADA_EFECTIVO'
            ? paginaMultas([
                crearMultaAdmin({
                  estado: 'PAGADA_EFECTIVO',
                  monto: 75,
                  fechaResolucion: new Date(ahora.getFullYear(), ahora.getMonth(), 3).toISOString(),
                }),
              ])
            : paginaMultas([]),
        );
      }
      if (fn === listarConfiguracionMultas) {
        return Promise.resolve([]);
      }
      if (fn === dictaminarUsuario) {
        pendientes = pendientes.slice(1);
      }
      return Promise.resolve({
        usuario: crearUsuario({ estado: 'ACTIVO' }),
        credencialQr: { id: 'qr' },
      });
    });
    TestBed.configureTestingModule({
      imports: [AdminDashboardComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 'admin-1', rol: 'ADMIN', nombre: 'Ada', apellidos: 'Admin' }),
            logout: vi.fn(),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(AdminDashboardComponent);
    await estabilizar();
  });

  afterEach(() => fixture.destroy());

  it('muestra las cuatro cifras reales', () => {
    expect(texto('[data-testid="kpi-usuarios"]')).toContain('1,234');
    expect(texto('[data-testid="kpi-usuarios"]')).toContain('97.2% sin adeudo');
    expect(texto('[data-testid="kpi-solicitudes"]')).toContain('7');
    expect(texto('[data-testid="kpi-acervo"]')).toContain('345');
    expect(texto('[data-testid="kpi-recaudado"]')).toContain('$75.00');
    expect(el().textContent).not.toContain('1,280');
    expect(el().textContent).not.toContain('120K+');
  });

  it('lista las 5 solicitudes más recientes y enlaza a la lista completa', () => {
    const filas = el().querySelectorAll('[data-testid="solicitud-admin"]');

    expect(filas).toHaveLength(5);
    expect(filas[0].textContent).toContain('Solicitante0');
    expect(el().textContent).not.toContain('Mariana Gómez Lozano');
    expect(el().querySelector('a[href="/admin/multas"]')?.textContent).toContain(
      'Ver las 7 solicitudes',
    );
  });

  it('aprueba una solicitud y recarga las cifras', async () => {
    const fila = el().querySelector('[data-testid="solicitud-admin"]') as HTMLElement;
    [...fila.querySelectorAll('button')].find((b) => b.textContent?.includes('Aprobar'))?.click();
    await estabilizar();
    const antes = invoke.mock.calls.length;
    [...document.body.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Confirmar aprobación'))
      ?.click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(dictaminarUsuario, {
      id: 's0',
      body: { nuevoEstado: 'ACTIVO' },
    });
    expect(invoke.mock.calls.slice(antes).map(([fn]) => fn)).toContain(obtenerKpisUsuarios);
    expect(texto('[data-testid="kpi-solicitudes"]')).toContain('6');
  });

  it('integra MfaSeguridadCardComponent y PersonalAdminComponent ocultando acciones sobre la propia cuenta', () => {
    expect(el().querySelector('app-mfa-seguridad-card')).not.toBeNull();
    expect(el().querySelector('app-personal-admin')).not.toBeNull();
    expect(el().querySelector('[data-testid="btn-nuevo-personal"]')).not.toBeNull();
    expect(el().textContent).toContain('Autenticación en dos pasos (MFA)');

    const filasPersonal = el().querySelectorAll('[data-testid="personal-admin-item"]');
    expect(filasPersonal).toHaveLength(2);
    expect(filasPersonal[0].textContent).toContain('Tu cuenta');
    expect(filasPersonal[0].textContent).not.toContain('Reiniciar MFA');
    expect(filasPersonal[0].querySelector('[data-testid="btn-editar-personal"]')).toBeNull();
    expect(filasPersonal[1].textContent).toContain('Laura Mendoza');
    expect(filasPersonal[1].textContent).toContain('Reiniciar MFA');
  });

  it('permite reiniciar el MFA de otro miembro del personal e ignora cancelación step-up', async () => {
    const mensajes = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(mensajes, 'add');
    const filasPersonal = el().querySelectorAll('[data-testid="personal-admin-item"]');
    const btnReset = [...filasPersonal[1].querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reiniciar MFA'),
    );

    invoke.mockImplementationOnce(() => Promise.reject(new MfaCanceladoError()));
    btnReset?.click();
    await estabilizar();

    const btnConfirmarCancel = [...document.body.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Confirmar reinicio MFA'),
    );
    btnConfirmarCancel?.click();
    await estabilizar();
    expect(addSpy).not.toHaveBeenCalled();

    const btnConfirmar = [...document.body.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Confirmar reinicio MFA'),
    );
    btnConfirmar?.click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(mfaResetUsuario, { id: 'bib-2' });
    expect(filasPersonal[1].textContent).toContain('Sin MFA');
    expect(
      document.body.querySelector('[data-testid="instrucciones-post-reset-mfa"]'),
    ).not.toBeNull();
  });
});
