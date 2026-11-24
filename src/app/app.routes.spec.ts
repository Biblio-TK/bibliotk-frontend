import { routes } from './app.routes';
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
});
