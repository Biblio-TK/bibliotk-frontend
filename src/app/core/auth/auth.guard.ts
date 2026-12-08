import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, type RolSesion } from './auth.service';

/**
 * Protege rutas que requieren una sesión vigente. Si el token guardado ya venció, limpia la sesión
 * y lleva a `/login?sesion=expirada` para que el usuario sepa por qué debe volver a entrar.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.sesionVigente()) {
    return true;
  }

  if (auth.token()) {
    auth.limpiarSesion();
    return router.createUrlTree(['/login'], {
      queryParams: { sesion: 'expirada', returnUrl: state.url },
    });
  }

  return router.createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url },
  });
};

/**
 * Valida que el rol firmado en el JWT sea uno de los permitidos para la vista. El rol guardado en
 * el storage no se usa: editarlo a mano no da acceso a vistas de otro rol. Quien tenga otro rol
 * se redirige a su propio panel.
 */
export const roleGuard = (...rolesPermitidos: RolSesion[]): CanActivateFn => {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const rol = auth.rolDeSesion();

    if (!rol) {
      return router.createUrlTree(['/login']);
    }

    if (rolesPermitidos.includes(rol)) {
      return true;
    }

    return router.createUrlTree([auth.getRedirectUrlForRole(rol)]);
  };
};
