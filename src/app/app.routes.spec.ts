import { routes } from './app.routes';
import { RegistroSolicitudComponent } from './features/auth/registro-solicitud/registro-solicitud.component';
import { LectorDashboardComponent } from './features/lector/lector-dashboard.component';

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

  it('/solicitar-acceso es pública y /registro redirige a ella (RF-01)', async () => {
    const solicitud = routes.find((r) => r.path === 'solicitar-acceso');
    const alias = routes.find((r) => r.path === 'registro');

    expect(await solicitud?.loadComponent?.()).toBe(RegistroSolicitudComponent);
    expect(solicitud?.canActivate).toBeUndefined();
    expect(alias?.redirectTo).toBe('solicitar-acceso');
    expect(alias?.pathMatch).toBe('full');
  });
});
