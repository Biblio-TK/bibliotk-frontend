import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { listarConfiguracionMultas } from '../../core/api/fn/multas/listar-configuracion-multas';
import { listarMultas } from '../../core/api/fn/multas/listar-multas';
import { dictaminarUsuario } from '../../core/api/fn/usuarios/dictaminar-usuario';
import { listarUsuarios } from '../../core/api/fn/usuarios/listar-usuarios';
import { obtenerKpisUsuarios } from '../../core/api/fn/usuarios/obtener-kpis-usuarios';
import { AuthService } from '../../core/auth/auth.service';
import { crearMultaAdmin, paginaMultas } from '../multas/testing/multas.fixture';
import { crearUsuario } from '../usuarios/testing/usuarios.fixture';
import { AdminDashboardComponent } from './admin-dashboard.component';

describe('AdminDashboardComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<AdminDashboardComponent>;
  let pendientes = Array.from({ length: 7 }, (_, i) =>
    crearUsuario({ id: `s${i}`, nombre: `Solicitante${i}` }),
  );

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
      body: { nuevoEstado: 'ACTIVO', aprobadoPorId: 'admin-1' },
    });
    expect(invoke.mock.calls.slice(antes).map(([fn]) => fn)).toContain(obtenerKpisUsuarios);
    expect(texto('[data-testid="kpi-solicitudes"]')).toContain('6');
  });
});
