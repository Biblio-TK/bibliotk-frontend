import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { authGuard, roleGuard } from './auth.guard';
import { AuthService, type RolSesion } from './auth.service';

describe('guards de autenticación', () => {
  const sesionVigente = vi.fn<() => boolean>();
  const token = vi.fn<() => string | null>();
  const rolDeSesion = vi.fn<() => RolSesion | null>();
  const limpiarSesion = vi.fn();

  const ruta = {} as ActivatedRouteSnapshot;
  const estado = (url: string): RouterStateSnapshot => ({ url }) as RouterStateSnapshot;

  function serializar(resultado: unknown): string | boolean {
    return resultado instanceof UrlTree
      ? TestBed.inject(Router).serializeUrl(resultado)
      : (resultado as boolean);
  }

  beforeEach(() => {
    sesionVigente.mockReset().mockReturnValue(true);
    token.mockReset().mockReturnValue('jwt');
    rolDeSesion.mockReset().mockReturnValue('LECTOR');
    limpiarSesion.mockReset();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            sesionVigente,
            token,
            rolDeSesion,
            limpiarSesion,
            getRedirectUrlForRole: (rol?: RolSesion | null) =>
              rol === 'ADMIN' ? '/admin' : rol === 'BIBLIOTECARIO' ? '/bibliotecario' : '/lector',
          },
        },
      ],
    });
  });

  describe('authGuard', () => {
    it('deja pasar con una sesión vigente', () => {
      const resultado = TestBed.runInInjectionContext(() => authGuard(ruta, estado('/lector')));

      expect(resultado).toBe(true);
    });

    it('con un token vencido limpia la sesión y redirige con el aviso de expiración', () => {
      sesionVigente.mockReturnValue(false);

      const resultado = TestBed.runInInjectionContext(() =>
        authGuard(ruta, estado('/admin/multas')),
      );

      expect(limpiarSesion).toHaveBeenCalled();
      expect(serializar(resultado)).toBe('/login?sesion=expirada&returnUrl=%2Fadmin%2Fmultas');
    });

    it('sin sesión redirige a /login sin aviso', () => {
      sesionVigente.mockReturnValue(false);
      token.mockReturnValue(null);

      const resultado = TestBed.runInInjectionContext(() => authGuard(ruta, estado('/lector')));

      expect(limpiarSesion).not.toHaveBeenCalled();
      expect(serializar(resultado)).toBe('/login?returnUrl=%2Flector');
    });
  });

  describe('roleGuard', () => {
    it('acepta cualquiera de los roles declarados', () => {
      rolDeSesion.mockReturnValue('BIBLIOTECARIO');

      const resultado = TestBed.runInInjectionContext(() =>
        roleGuard('ADMIN', 'BIBLIOTECARIO')(ruta, estado('/x')),
      );

      expect(resultado).toBe(true);
    });

    it('redirige a su propio panel a quien tiene otro rol en el token', () => {
      rolDeSesion.mockReturnValue('LECTOR');

      const resultado = TestBed.runInInjectionContext(() =>
        roleGuard('ADMIN')(ruta, estado('/admin')),
      );

      expect(serializar(resultado)).toBe('/lector');
    });

    it('sin rol en el token manda a /login', () => {
      rolDeSesion.mockReturnValue(null);

      const resultado = TestBed.runInInjectionContext(() =>
        roleGuard('LECTOR')(ruta, estado('/lector')),
      );

      expect(serializar(resultado)).toBe('/login');
    });
  });
});
