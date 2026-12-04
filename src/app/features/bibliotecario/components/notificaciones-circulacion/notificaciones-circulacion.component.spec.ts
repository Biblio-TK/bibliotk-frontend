import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Api } from '../../../../core/api/api';
import { listarMultas } from '../../../../core/api/fn/multas/listar-multas';
import { obtenerKpisCirculacion } from '../../../../core/api/fn/prestamos/obtener-kpis-circulacion';
import { listarUsuarios } from '../../../../core/api/fn/usuarios/listar-usuarios';
import {
  NotificacionesCirculacionComponent,
  SeccionNotificacion,
} from './notificaciones-circulacion.component';

describe('NotificacionesCirculacionComponent', () => {
  let fixture: ComponentFixture<NotificacionesCirculacionComponent>;
  const invoke = vi.fn();

  let kpisMock = {
    devueltosHoy: 3,
    porVencerHoy: 2,
    prestadosHoy: 5,
    prestamosActivos: 12,
    vencidos: 4,
  };
  let usuariosPendientesTotal = 3;
  let multasPendientesTotal = 1;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function inicializar(): Promise<void> {
    fixture = TestBed.createComponent(NotificacionesCirculacionComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    kpisMock = {
      devueltosHoy: 3,
      porVencerHoy: 2,
      prestadosHoy: 5,
      prestamosActivos: 12,
      vencidos: 4,
    };
    usuariosPendientesTotal = 3;
    multasPendientesTotal = 1;

    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === obtenerKpisCirculacion) {
        return Promise.resolve(kpisMock);
      }
      if (fn === listarUsuarios) {
        return Promise.resolve({
          data: [],
          meta: { page: 1, limit: 1, totalItems: usuariosPendientesTotal, totalPages: 1 },
        });
      }
      if (fn === listarMultas) {
        return Promise.resolve({
          items: [],
          meta: {
            page: 1,
            limit: 1,
            totalItems: multasPendientesTotal,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        });
      }
      return Promise.resolve({});
    });

    await TestBed.configureTestingModule({
      imports: [NotificacionesCirculacionComponent],
      providers: [{ provide: Api, useValue: { invoke } }],
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
  });

  it('muestra en el badge el conteo real acumulado y oculta el badge cuando hay 0 alertas', async () => {
    await inicializar();

    const badge = el().querySelector('[data-testid="notificaciones-badge"]');
    expect(badge?.textContent?.trim()).toBe('10');
    expect(invoke).toHaveBeenCalledWith(obtenerKpisCirculacion);
    expect(invoke).toHaveBeenCalledWith(listarUsuarios, { page: 1, limit: 1, estado: 'PENDIENTE' });
    expect(invoke).toHaveBeenCalledWith(listarMultas, { page: 1, limit: 1, estado: 'PENDIENTE' });

    kpisMock = { ...kpisMock, vencidos: 0, porVencerHoy: 0 };
    usuariosPendientesTotal = 0;
    multasPendientesTotal = 0;

    await fixture.componentInstance.cargarAlertas();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="notificaciones-badge"]')).toBeNull();

    const bellBtn = el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    bellBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="notificaciones-vacias"]')).not.toBeNull();
    expect(el().textContent).toContain('Todo al día');
  });

  it('muestra 99+ en el badge cuando el total supera 99 alertas', async () => {
    kpisMock = { ...kpisMock, vencidos: 60, porVencerHoy: 20 };
    usuariosPendientesTotal = 15;
    multasPendientesTotal = 10;

    await inicializar();

    const badge = el().querySelector('[data-testid="notificaciones-badge"]');
    expect(badge?.textContent?.trim()).toBe('99+');
  });

  it('abre y cierra el popover con la campana, clic fuera y Escape actualizando aria-expanded', async () => {
    await inicializar();

    const bellBtn = el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    expect(bellBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#notificaciones-circulacion-panel')).toBeNull();

    bellBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(bellBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(el().querySelector('#notificaciones-circulacion-panel')).not.toBeNull();

    document.body.click();
    fixture.detectChanges();
    expect(el().querySelector('#notificaciones-circulacion-panel')).toBeNull();
    expect(bellBtn?.getAttribute('aria-expanded')).toBe('false');

    bellBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('#notificaciones-circulacion-panel')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el().querySelector('#notificaciones-circulacion-panel')).toBeNull();
  });

  it('renderiza alertas reales y emite la sección correspondiente al hacer clic cerrando el popover', async () => {
    await inicializar();

    const emitidas: SeccionNotificacion[] = [];
    fixture.componentInstance.navegarASeccion.subscribe((seccion) => emitidas.push(seccion));

    const bellBtn = el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    const abrirPanel = async (): Promise<void> => {
      bellBtn?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    await abrirPanel();
    expect(el().textContent).toContain('4 préstamos vencidos');
    expect(el().textContent).toContain('2 préstamos vencen hoy');
    expect(el().textContent).toContain('3 solicitudes de registro pendientes');
    expect(el().textContent).toContain('1 multa pendiente de cobro');

    el().querySelector<HTMLButtonElement>('[data-testid="alerta-prestamos-vencidos"]')?.click();
    fixture.detectChanges();
    expect(emitidas).toEqual(['MOSTRADOR']);
    expect(el().querySelector('#notificaciones-circulacion-panel')).toBeNull();

    await abrirPanel();
    el().querySelector<HTMLButtonElement>('[data-testid="alerta-prestamos-por-vencer"]')?.click();
    fixture.detectChanges();
    expect(emitidas).toEqual(['MOSTRADOR', 'MOSTRADOR']);

    await abrirPanel();
    el().querySelector<HTMLButtonElement>('[data-testid="alerta-solicitudes-registro"]')?.click();
    fixture.detectChanges();
    expect(emitidas).toEqual(['MOSTRADOR', 'MOSTRADOR', 'ALUMNOS']);

    await abrirPanel();
    el().querySelector<HTMLButtonElement>('[data-testid="alerta-multas-pendientes"]')?.click();
    fixture.detectChanges();
    expect(emitidas).toEqual(['MOSTRADOR', 'MOSTRADOR', 'ALUMNOS', 'MULTAS']);
    expect(el().querySelector('#notificaciones-circulacion-panel')).toBeNull();
  });

  it('tolera fallos totales de API mostrando mensaje de error sin romper el panel', async () => {
    invoke.mockImplementation(() => Promise.reject(new Error('Sin conexión')));

    await inicializar();

    expect(el().querySelector('[data-testid="notificaciones-badge"]')).toBeNull();

    el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'No fue posible actualizar las alertas de circulación.',
    );
  });
});
