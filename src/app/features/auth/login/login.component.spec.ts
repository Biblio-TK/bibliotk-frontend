import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { AuthService } from '../../../core/auth/auth.service';
import { MFA_QR_GENERATOR } from '../../../core/auth/mfa-qr.token';
import { ThemeService } from '../../../core/theme/theme.service';
import { LoginComponent } from './login.component';

function escribirCampo(input: HTMLInputElement | null, valor: string): void {
  if (!input) {
    throw new Error('Falta un campo del formulario');
  }
  input.value = valor;
  input.dispatchEvent(new Event('input'));
}

describe('LoginComponent: estado de la cuenta', () => {
  let fixture: ComponentFixture<LoginComponent>;
  const generarQr = vi.fn().mockResolvedValue('data:image/png;base64,MOCK_QR_DATA');

  beforeEach(() => {
    generarQr.mockClear();
  });

  it('muestra el motivo del backend cuando la cuenta está pendiente', async () => {
    const mensaje = 'Su solicitud de registro aún se encuentra pendiente de revisión.';
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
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

    escribirCampo(
      el.querySelector('input:not([type="password"]):not([type="checkbox"])'),
      '20260001',
    );
    escribirCampo(el.querySelector('input[type="password"]'), 'ClaveDePrueba1!');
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
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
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
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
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
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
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

  it('no muestra el indicador "Conexión segura TLS" y conserva el selector de tema', () => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false, currentUser: () => null },
        },
      ],
    });
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    const raiz = login.nativeElement as HTMLElement;

    expect(raiz.textContent).not.toContain('Conexión segura TLS');
    expect(raiz.querySelector('button[aria-label*="Cambiar a modo"]')).not.toBeNull();
  });

  it('pasa a MFA_VERIFICAR cuando mfaRequired=true, permite usar código de respaldo y redirige por rol', async () => {
    const completeMfaLogin = vi.fn().mockResolvedValue({ user: { rol: 'ADMIN' } });
    const pendingMfaToken = signal<string | null>('temp-mfa-token');

    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            currentUser: () => null,
            pendingMfaToken,
            clearPendingMfa: () => pendingMfaToken.set(null),
            login: vi.fn().mockResolvedValue({ mfaRequired: true, mfaToken: 'temp-mfa-token' }),
            completeMfaLogin,
            getRedirectUrlForRole: (rol?: string) => (rol === 'ADMIN' ? '/admin' : '/lector'),
          },
        },
      ],
    });

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const comp = TestBed.createComponent(LoginComponent);
    comp.detectChanges();
    const raiz = comp.nativeElement as HTMLElement;

    escribirCampo(raiz.querySelector('#identifier'), 'admin@bibliotk.utt.edu.mx');
    escribirCampo(raiz.querySelector('#password'), 'AdminBiblio2026!');
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();

    expect(raiz.querySelector('#mfa-totp-code')).not.toBeNull();

    const btnRespaldo = Array.from(raiz.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Usar un código de respaldo'),
    );
    btnRespaldo?.click();
    comp.detectChanges();

    escribirCampo(raiz.querySelector('#mfa-backup-code'), 'ABCDE-12345');
    comp.detectChanges();
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    expect(completeMfaLogin).toHaveBeenCalledWith({ codigoRespaldo: 'ABCDE-12345' });
    expect(navigate).toHaveBeenCalledWith('/admin');
  });

  it('maneja errores MFA_LOCKED, 429 y token expirado en MFA_VERIFICAR', async () => {
    const pendingMfaToken = signal<string | null>('temp-mfa-token');
    const completeMfaLogin = vi.fn();

    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            currentUser: () => null,
            pendingMfaToken,
            clearPendingMfa: () => pendingMfaToken.set(null),
            login: vi.fn().mockResolvedValue({ mfaRequired: true, mfaToken: 'temp-mfa-token' }),
            completeMfaLogin,
            getRedirectUrlForRole: () => '/bibliotecario',
          },
        },
      ],
    });

    const comp = TestBed.createComponent(LoginComponent);
    comp.detectChanges();
    const raiz = comp.nativeElement as HTMLElement;

    escribirCampo(raiz.querySelector('#identifier'), 'bibliotecario@bibliotk.utt.edu.mx');
    escribirCampo(raiz.querySelector('#password'), 'BiblioStaff2026!');
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();

    completeMfaLogin.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 429,
        error: { statusCode: 429, message: 'Too Many Requests' },
      }),
    );
    escribirCampo(raiz.querySelector('#mfa-totp-code'), '123456');
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();
    expect(raiz.textContent).toContain('Demasiados intentos');

    completeMfaLogin.mockImplementationOnce(() => {
      pendingMfaToken.set(null);
      return Promise.reject(
        new HttpErrorResponse({
          status: 401,
          error: { statusCode: 401, message: 'Token inválido o expirado.' },
        }),
      );
    });
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();

    expect(raiz.querySelector('#identifier')).not.toBeNull();
    expect(raiz.textContent).toContain('Tu sesión de verificación expiró');

    pendingMfaToken.set('temp-mfa-token-2');
    escribirCampo(raiz.querySelector('#identifier'), 'bibliotecario@bibliotk.utt.edu.mx');
    escribirCampo(raiz.querySelector('#password'), 'BiblioStaff2026!');
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();

    completeMfaLogin.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 403,
        error: {
          statusCode: 403,
          code: 'MFA_LOCKED',
          message: 'Verificación MFA bloqueada temporalmente.',
        },
      }),
    );
    escribirCampo(raiz.querySelector('#mfa-totp-code'), '654321');
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();

    expect(raiz.textContent).toContain('Verificación MFA bloqueada temporalmente.');
    const submitBtn = raiz.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitBtn?.disabled).toBe(true);
  });

  it('ejecuta enrolamiento MFA_ENROLAR con QR y muestra 10 códigos en MFA_RESPALDO antes de redirigir', async () => {
    const codigos = Array.from({ length: 10 }, (_, idx) => `CODE${idx}-ABCDE`);
    const pendingMfaToken = signal<string | null>('temp-setup-token');
    const startMfaSetup = vi.fn().mockResolvedValue({
      otpauthUri: 'otpauth://totp/Biblio-TK:biblio?secret=JBSWY3DPEHPK3PXP',
      secretoBase32: 'JBSWY3DPEHPK3PXP',
    });
    const activateMfa = vi.fn().mockResolvedValue({
      accessToken: 'jwt-final',
      tokenType: 'Bearer',
      expiresIn: 28800,
      user: { rol: 'BIBLIOTECARIO' },
      codigosRespaldo: codigos,
    });

    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            currentUser: () => null,
            pendingMfaToken,
            clearPendingMfa: () => pendingMfaToken.set(null),
            login: vi
              .fn()
              .mockResolvedValue({ mfaSetupRequired: true, mfaToken: 'temp-setup-token' }),
            startMfaSetup,
            activateMfa,
            getRedirectUrlForRole: (rol?: string) =>
              rol === 'BIBLIOTECARIO' ? '/bibliotecario' : '/lector',
          },
        },
      ],
    });

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const comp = TestBed.createComponent(LoginComponent);
    comp.detectChanges();
    const raiz = comp.nativeElement as HTMLElement;

    escribirCampo(raiz.querySelector('#identifier'), 'bibliotecario@bibliotk.utt.edu.mx');
    escribirCampo(raiz.querySelector('#password'), 'BiblioStaff2026!');
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    comp.detectChanges();

    expect(startMfaSetup).toHaveBeenCalledTimes(1);
    expect(generarQr).toHaveBeenCalledWith(
      'otpauth://totp/Biblio-TK:biblio?secret=JBSWY3DPEHPK3PXP',
      { width: 220, margin: 1 },
    );
    expect(raiz.textContent).toContain('JBSWY3DPEHPK3PXP');
    const qrImg = raiz.querySelector<HTMLImageElement>(
      'img[alt="Código QR para configurar autenticador TOTP"]',
    );
    expect(qrImg?.getAttribute('src')).toBe('data:image/png;base64,MOCK_QR_DATA');

    escribirCampo(raiz.querySelector('#mfa-activate-code'), '123456');
    comp.detectChanges();
    raiz.querySelector('form')?.dispatchEvent(new Event('submit'));
    await comp.whenStable();
    comp.detectChanges();

    expect(activateMfa).toHaveBeenCalledWith('123456');
    for (const c of codigos) {
      expect(raiz.textContent).toContain(c);
    }

    const btnContinuar = Array.from(raiz.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ya guardé mis códigos'),
    );
    btnContinuar?.click();
    await comp.whenStable();

    expect(navigate).toHaveBeenCalledWith('/bibliotecario');
  });
});

describe('LoginComponent: recuperación de contraseña', () => {
  it('muestra el enlace "¿Olvidaste tu contraseña?" hacia /recuperar-password y el banner tras restablecer', () => {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({ passwordRestablecida: '1' }) },
          },
        },
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false, currentUser: () => null },
        },
      ],
    });

    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const raiz = fixture.nativeElement as HTMLElement;

    const enlace = raiz.querySelector('[data-testid="link-recuperar-password"]');
    expect(enlace?.textContent).toContain('¿Olvidaste tu contraseña?');
    expect(enlace?.getAttribute('href')).toBe('/recuperar-password');

    const banner = raiz.querySelector('[data-testid="login-success-banner"]');
    expect(banner?.textContent).toContain('Tu contraseña ha sido restablecida correctamente');
    fixture.destroy();
  });
});

describe('LoginComponent: sesión cerrada por el sistema', () => {
  function crear(queryParams: Record<string, string>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false, currentUser: () => null },
        },
      ],
    });
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('avisa de forma accesible que la sesión expiró', () => {
    const raiz = crear({ sesion: 'expirada', returnUrl: '/lector' });

    const aviso = raiz.querySelector('[data-testid="login-sesion-banner"]');
    expect(aviso?.getAttribute('role')).toBe('status');
    expect(aviso?.textContent).toContain('Tu sesión expiró. Inicia sesión nuevamente.');
  });

  it('avisa cuando la sesión fue cerrada desde otro dispositivo', () => {
    const raiz = crear({ sesion: 'revocada', returnUrl: '/lector' });

    const aviso = raiz.querySelector('[data-testid="login-sesion-banner"]');
    expect(aviso?.getAttribute('role')).toBe('status');
    expect(aviso?.textContent).toContain('Tu sesión se cerró desde otro dispositivo.');
  });

  it('avisa cuando la cuenta dejó de estar activa', () => {
    const raiz = crear({ sesion: 'cuenta-inactiva' });

    expect(raiz.querySelector('[data-testid="login-sesion-banner"]')?.textContent).toContain(
      'Tu cuenta ya no está activa',
    );
  });

  it('no muestra aviso con un motivo desconocido', () => {
    const raiz = crear({ sesion: '<script>' });

    expect(raiz.querySelector('[data-testid="login-sesion-banner"]')).toBeNull();
  });
});
