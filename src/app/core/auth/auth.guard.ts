import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/**
 * Protege rutas que requieren que el usuario esté autenticado.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url },
  });
};

/**
 * Valida que el usuario autenticado cuente con el rol específico requerido para la vista.
 * Si cuenta con otro rol, lo redirige automáticamente a su panel correspondiente.
 */
export const roleGuard = (expectedRole: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR'): CanActivateFn => {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const user = auth.currentUser();

    if (!user) {
      return router.createUrlTree(['/login']);
    }

    if (user.rol === expectedRole) {
      return true;
    }

    return router.createUrlTree([auth.getRedirectUrlForRole(user.rol)]);
  };
};
