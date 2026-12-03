import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { AuthService } from '../../../core/auth/auth.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { LoginComponent } from './login.component';

describe('LoginComponent: estado de la cuenta', () => {
  let fixture: ComponentFixture<LoginComponent>;

  it('muestra el motivo del backend cuando la cuenta está pendiente', async () => {
    const mensaje = 'Su solicitud de registro aún se encuentra pendiente de revisión.';
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            currentUser: () => null,
            login: () =>
              Promise.reject(
                new HttpErrorResponse({
                  status: 403,
                  error: { statusCode: 403, message: mensaje },
                }),
              ),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const escribir = (input: HTMLInputElement | null, valor: string): void => {
      if (!input) {
        throw new Error('Falta un campo del formulario');
      }
      input.value = valor;
      input.dispatchEvent(new Event('input'));
    };
    escribir(el.querySelector('input:not([type="password"]):not([type="checkbox"])'), '20260001');
    escribir(el.querySelector('input[type="password"]'), 'ClaveDePrueba1!');
    fixture.detectChanges();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain(mensaje);
  });

  it('ofrece registrarse en lugar de activar la credencial', () => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false, currentUser: () => null },
        },
      ],
    });
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    const enlace = (login.nativeElement as HTMLElement).querySelector('a[href="/registro"]');

    expect(enlace?.textContent).toContain('Regístrate');
    expect((login.nativeElement as HTMLElement).textContent).not.toContain('Activa tu credencial');
  });

  it.each([
    ['/lector/autoprestamo', '/lector/autoprestamo'],
    ['https://ejemplo.test', '/lector'],
    ['//ejemplo.test', '/lector'],
  ])('tras iniciar sesión con returnUrl=%s navega a %s', async (returnUrl, destino) => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ returnUrl }) } },
        },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            currentUser: () => null,
            login: () => Promise.resolve({ user: { rol: 'LECTOR' } }),
            getRedirectUrlForRole: () => '/lector',
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    const raiz = login.nativeElement as HTMLElement;
    const escribirCampo = (input: HTMLInputElement | null, valor: string): void => {
      if (input) {
        input.value = valor;
        input.dispatchEvent(new Event('input'));
      }
    };
    escribirCampo(
      raiz.querySelector('input:not([type="password"]):not([type="checkbox"])'),
      '20260001',
    );
    escribirCampo(raiz.querySelector('input[type="password"]'), 'ClaveDePrueba1!');
    login.detectChanges();
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await login.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    expect(navigate).toHaveBeenCalledWith(destino);
  });

  it('alterna entre modo claro y modo oscuro con ThemeService desde /login', () => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false, currentUser: () => null },
        },
      ],
    });
    const themeService = TestBed.inject(ThemeService);
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    const raiz = login.nativeElement as HTMLElement;

    const btnTema = (): HTMLButtonElement | null =>
      raiz.querySelector('button[aria-label*="Cambiar a modo"]');

    const inicialOscuro = themeService.isDark();
    expect(btnTema()?.getAttribute('aria-label')).toBe(
      inicialOscuro ? 'Cambiar a modo Día' : 'Cambiar a modo Noche',
    );

    btnTema()?.click();
    login.detectChanges();

    expect(themeService.isDark()).toBe(!inicialOscuro);
    expect(document.documentElement.getAttribute('data-theme')).toBe(
      !inicialOscuro ? 'dark' : 'light',
    );
    expect(btnTema()?.getAttribute('aria-label')).toBe(
      !inicialOscuro ? 'Cambiar a modo Día' : 'Cambiar a modo Noche',
    );
  });

  it('mantiene el ojito dentro del campo de contraseña sin p-ripple y alterna visibilidad', () => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false, currentUser: () => null },
        },
      ],
    });
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    const raiz = login.nativeElement as HTMLElement;

    const inputPassword = raiz.querySelector<HTMLInputElement>('#password')!;
    const btnOjo = raiz.querySelector<HTMLButtonElement>('button.login-password-toggle')!;

    expect(btnOjo).not.toBeNull();
    expect(btnOjo.classList.contains('p-ripple')).toBe(false);
    expect(btnOjo.parentElement?.contains(inputPassword)).toBe(true);
    expect(inputPassword.type).toBe('password');
    expect(btnOjo.getAttribute('aria-label')).toBe('Ver contraseña');

    btnOjo.click();
    login.detectChanges();

    expect(inputPassword.type).toBe('text');
    expect(btnOjo.getAttribute('aria-label')).toBe('Ocultar contraseña');
  });
});
