import { routes } from './app.routes';
import { AutoprestamoPageComponent } from './features/autoprestamo/autoprestamo-page.component';
import { RegistroComponent } from './features/auth/registro/registro.component';
import { RegistroSolicitudComponent } from './features/auth/registro-solicitud/registro-solicitud.component';
import { LectorDashboardComponent } from './features/lector/lector-dashboard.component';
import { AdminMultasPageComponent } from './features/multas/admin-multas-page.component';

describe('rutas del lector', () => {
  it('/lector carga el panel real con guardias', async () => {
    const ruta = routes.find((r) => r.path === 'lector');

    expect(await ruta?.loadComponent?.()).toBe(LectorDashboardComponent);
    expect(ruta?.canActivate).toHaveLength(2);
  });

  it('/lector/prestamos redirige a /lector', () => {
    const ruta = routes.find((r) => r.path === 'lector/prestamos');

    expect(ruta?.redirectTo).toBe('lector');
    expect(ruta?.pathMatch).toBe('full');
  });

  it('/solicitar-acceso es pública (RF-01)', async () => {
    const solicitud = routes.find((r) => r.path === 'solicitar-acceso');

    expect(await solicitud?.loadComponent?.()).toBe(RegistroSolicitudComponent);
    expect(solicitud?.canActivate).toBeUndefined();
  });
});

describe('rutas de multas', () => {
  it.each([
    ['bibliotecario/multas', 'MULTAS'],
    ['bibliotecario/configuracion', 'CONFIG'],
  ])('/%s abre la sección %s del bibliotecario', (path, seccion) => {
    const ruta = routes.find((r) => r.path === path);

    expect(ruta?.data?.['initialSection']).toBe(seccion);
    expect(ruta?.canActivate).toHaveLength(2);
  });

  it('/admin/multas carga el panel de multas para ADMIN', async () => {
    const ruta = routes.find((r) => r.path === 'admin/multas');

    expect(await ruta?.loadComponent?.()).toBe(AdminMultasPageComponent);
    expect(ruta?.canActivate).toHaveLength(2);
  });
});

describe('ruta de registro', () => {
  it('/registro carga la solicitud de cuenta sin guardias', async () => {
    const ruta = routes.find((r) => r.path === 'registro');

    expect(await ruta?.loadComponent?.()).toBe(RegistroComponent);
    expect(ruta?.canActivate).toBeUndefined();
  });
});

describe('ruta de autopréstamo', () => {
  it('/lector/autoprestamo carga la página con guardias de lector', async () => {
    const ruta = routes.find((r) => r.path === 'lector/autoprestamo');

    expect(await ruta?.loadComponent?.()).toBe(AutoprestamoPageComponent);
    expect(ruta?.canActivate).toHaveLength(2);
  });
});

describe('ruta de validación de autopréstamo', () => {
  it('/bibliotecario/validar-autoprestamo abre su sección', () => {
    const ruta = routes.find((r) => r.path === 'bibliotecario/validar-autoprestamo');

    expect(ruta?.data?.['initialSection']).toBe('VALIDAR_AUTOPRESTAMO');
    expect(ruta?.canActivate).toHaveLength(2);
  });
});
