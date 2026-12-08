import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { cerrarOtrasSesiones } from '../../../../core/api/fn/auth/cerrar-otras-sesiones';
import { cerrarSesion } from '../../../../core/api/fn/auth/cerrar-sesion';
import { listarSesiones } from '../../../../core/api/fn/auth/listar-sesiones';
import type { SesionActivaDto } from '../../../../core/api/models/sesion-activa-dto';
import { MfaCanceladoError } from '../../../../core/services/api-error.util';
import { SesionesActivasComponent } from './sesiones-activas.component';

function crearSesion(parcial: Partial<SesionActivaDto> = {}): SesionActivaDto {
  return {
    id: 'ses-1',
    dispositivo: 'Chrome en Windows',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    ip: '192.168.1.10',
    creadaEn: '2026-12-08T14:00:00.000Z',
    ultimaActividadEn: '2026-12-08T15:30:00.000Z',
    expiraEn: '2026-12-08T22:00:00.000Z',
    actual: false,
    ...parcial,
  };
}

describe('SesionesActivasComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<SesionesActivasComponent>;

  const raiz = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function montar(): Promise<void> {
    fixture = TestBed.createComponent(SesionesActivasComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    invoke.mockReset();
    TestBed.configureTestingModule({
      imports: [SesionesActivasComponent],
      providers: [MessageService, { provide: Api, useValue: { invoke } }],
    });
  });

  afterEach(() => {
    fixture?.destroy();
  });

  it('lista las sesiones activas con dispositivo, IP, fechas y etiqueta "Esta sesión" primero', async () => {
    const remota = crearSesion({
      id: 'ses-remota',
      dispositivo: 'Safari en iPhone',
      ip: '::ffff:10.0.0.25',
      actual: false,
    });
    const actual = crearSesion({
      id: 'ses-actual',
      dispositivo: 'Firefox en Linux',
      ip: '192.168.1.50',
      actual: true,
    });
    invoke.mockResolvedValueOnce([remota, actual]);

    await montar();

    expect(invoke).toHaveBeenCalledWith(listarSesiones);
    const lista = raiz().querySelector('ul[aria-label="Lista de sesiones activas"]');
    expect(lista).not.toBeNull();

    const items = [...raiz().querySelectorAll('[data-testid="sesion-activa-item"]')];
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('Firefox en Linux');
    expect(items[0]?.textContent).toContain('Esta sesión');
    expect(items[0]?.textContent).toContain('192.168.1.50');
    expect(items[0]?.querySelector('[data-testid="btn-cerrar-sesion"]')).toBeNull();

    expect(items[1]?.textContent).toContain('Safari en iPhone');
    expect(items[1]?.textContent).toContain('10.0.0.25');
    expect(items[1]?.querySelector('[data-testid="btn-cerrar-sesion"]')).not.toBeNull();
  });

  it('pide confirmación antes de cerrar una sesión individual y permite cancelar o confirmar', async () => {
    const actual = crearSesion({ id: 'ses-actual', actual: true });
    const remota = crearSesion({
      id: 'ses-remota-2',
      dispositivo: 'Edge en Windows',
      ip: '172.16.0.4',
      actual: false,
    });
    invoke
      .mockResolvedValueOnce([actual, remota])
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce([actual]);

    await montar();

    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-cerrar-sesion"]')?.click();
    fixture.detectChanges();

    const dialogo = raiz().querySelector('[data-testid="dialog-confirmar-cierre-sesion"]');
    expect(dialogo?.getAttribute('role')).toBe('dialog');
    expect(dialogo?.textContent).toContain('Edge en Windows');
    expect(invoke).toHaveBeenCalledTimes(1);

    // Cancelar con Escape no ejecuta el cierre
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(raiz().querySelector('[data-testid="dialog-confirmar-cierre-sesion"]')).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);

    // Volver a abrir y confirmar
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-cerrar-sesion"]')?.click();
    fixture.detectChanges();
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-confirmar-cierre-sesion"]')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(cerrarSesion, { id: 'ses-remota-2' });
    expect(raiz().querySelectorAll('[data-testid="sesion-activa-item"]')).toHaveLength(1);
    expect(raiz().querySelector('[data-testid="btn-cerrar-otras-sesiones"]')).toBeNull();
  });

  it('cierra todas las demás sesiones tras confirmar y conserva únicamente la sesión actual', async () => {
    const actual = crearSesion({
      id: 'ses-actual',
      dispositivo: 'Chrome en Windows',
      actual: true,
    });
    const r1 = crearSesion({ id: 'ses-r1', dispositivo: 'Android Chrome', actual: false });
    const r2 = crearSesion({ id: 'ses-r2', dispositivo: 'iPad Safari', actual: false });
    invoke
      .mockResolvedValueOnce([actual, r1, r2])
      .mockResolvedValueOnce({ revocadas: 2 })
      .mockResolvedValueOnce([actual]);

    await montar();

    const btnCerrarOtras = raiz().querySelector<HTMLButtonElement>(
      '[data-testid="btn-cerrar-otras-sesiones"]',
    );
    expect(btnCerrarOtras).not.toBeNull();
    btnCerrarOtras?.click();
    fixture.detectChanges();

    const dialogo = raiz().querySelector('[data-testid="dialog-confirmar-cierre-sesion"]');
    expect(dialogo?.textContent).toContain('2 sesiones remotas');

    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-confirmar-cierre-sesion"]')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(cerrarOtrasSesiones, {});
    const items = raiz().querySelectorAll('[data-testid="sesion-activa-item"]');
    expect(items).toHaveLength(1);
    expect(items[0]?.textContent).toContain('Esta sesión');
    expect(raiz().querySelector('[data-testid="btn-cerrar-otras-sesiones"]')).toBeNull();
  });

  it('muestra estados vacío y de error permitiendo reintentar la carga', async () => {
    invoke.mockRejectedValueOnce({ error: { message: 'Servicio temporalmente no disponible.' } });

    await montar();

    const alerta = raiz().querySelector('[data-testid="sesiones-error-carga"]');
    expect(alerta?.textContent).toContain('Servicio temporalmente no disponible.');

    invoke.mockResolvedValueOnce([]);
    alerta?.querySelector<HTMLButtonElement>('button')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(raiz().querySelector('[data-testid="sesiones-estado-vacio"]')).not.toBeNull();
  });

  it('ignora silenciosamente la cancelación del modal MFA step-up sin mostrar error', async () => {
    const actual = crearSesion({ id: 'ses-actual', actual: true });
    const remota = crearSesion({ id: 'ses-remota', actual: false });
    invoke.mockResolvedValueOnce([actual, remota]).mockRejectedValueOnce(new MfaCanceladoError());

    await montar();

    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-cerrar-sesion"]')?.click();
    fixture.detectChanges();
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-confirmar-cierre-sesion"]')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(raiz().querySelector('[data-testid="sesiones-error-accion"]')).toBeNull();
    expect(raiz().querySelectorAll('[data-testid="sesion-activa-item"]')).toHaveLength(2);
  });
});
