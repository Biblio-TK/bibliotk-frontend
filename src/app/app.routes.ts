import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/landing/landing.component').then((m) => m.LandingComponent),
  },
  {
    path: 'catalogo',
    loadComponent: () =>
      import('./features/catalogo/catalogo.component').then((m) => m.CatalogoComponent),
  },
  {
    path: 'catalogo/:id',
    loadComponent: () =>
      import('./features/catalogo/pages/book-detail-page/book-detail-page.component').then(
        (m) => m.BookDetailPageComponent,
      ),
  },
  {
    path: 'registro',
    loadComponent: () =>
      import('./features/auth/registro/registro.component').then((m) => m.RegistroComponent),
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'recuperar-password',
    loadComponent: () =>
      import('./features/auth/recuperar-password/recuperar-password.component').then(
        (m) => m.RecuperarPasswordComponent,
      ),
  },
  {
    path: 'restablecer-password',
    loadComponent: () =>
      import('./features/auth/restablecer-password/restablecer-password.component').then(
        (m) => m.RestablecerPasswordComponent,
      ),
  },
  {
    path: 'solicitar-acceso',
    loadComponent: () =>
      import('./features/auth/registro-solicitud/registro-solicitud.component').then(
        (m) => m.RegistroSolicitudComponent,
      ),
  },
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard('ADMIN')],
    loadComponent: () =>
      import('./features/admin/admin-dashboard.component').then((m) => m.AdminDashboardComponent),
  },
  {
    path: 'admin/multas',
    canActivate: [authGuard, roleGuard('ADMIN')],
    loadComponent: () =>
      import('./features/multas/admin-multas-page.component').then(
        (m) => m.AdminMultasPageComponent,
      ),
  },

  {
    path: 'bibliotecario',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
  },
  {
    path: 'bibliotecario/mostrador',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
    data: { initialSection: 'MOSTRADOR' },
  },
  {
    path: 'bibliotecario/catalogacion/nueva',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
    data: { initialSection: 'ALTA_MATERIAL' },
  },
  {
    path: 'bibliotecario/usuarios',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
    data: { initialSection: 'ALUMNOS' },
  },
  {
    path: 'bibliotecario/validar-autoprestamo',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
    data: { initialSection: 'VALIDAR_AUTOPRESTAMO' },
  },
  {
    path: 'bibliotecario/multas',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
    data: { initialSection: 'MULTAS' },
  },
  {
    path: 'bibliotecario/configuracion',
    canActivate: [authGuard, roleGuard('BIBLIOTECARIO')],
    loadComponent: () =>
      import('./features/bibliotecario/bibliotecario-dashboard.component').then(
        (m) => m.BibliotecarioDashboardComponent,
      ),
    data: { initialSection: 'CONFIG' },
  },

  {
    path: 'admin/catalogacion/nueva',
    canActivate: [authGuard, roleGuard('ADMIN')],
    loadComponent: () =>
      import('./features/catalogacion/pages/book-ingestion-page/book-ingestion-page.component').then(
        (m) => m.BookIngestionPageComponent,
      ),
  },
  {
    path: 'lector/autoprestamo',
    canActivate: [authGuard, roleGuard('LECTOR')],
    loadComponent: () =>
      import('./features/autoprestamo/autoprestamo-page.component').then(
        (m) => m.AutoprestamoPageComponent,
      ),
  },
  {
    path: 'lector/credencial',
    canActivate: [authGuard, roleGuard('LECTOR')],
    loadComponent: () =>
      import('./features/lector/pages/credencial-page/credencial-page.component').then(
        (m) => m.CredencialPageComponent,
      ),
  },
  {
    path: 'lector/prestamos',
    redirectTo: 'lector',
    pathMatch: 'full',
  },
  {
    path: 'lector',
    canActivate: [authGuard, roleGuard('LECTOR')],
    loadComponent: () =>
      import('./features/lector/lector-dashboard.component').then(
        (m) => m.LectorDashboardComponent,
      ),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard, roleGuard('ADMIN', 'BIBLIOTECARIO', 'LECTOR')],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
