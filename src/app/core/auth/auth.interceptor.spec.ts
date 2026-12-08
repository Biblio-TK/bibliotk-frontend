import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  const token = signal<string | null>(null);
  const pendingMfaToken = signal<string | null>(null);
  const clearPendingMfa = vi.fn(() => {
    pendingMfaToken.set(null);
  });
  const cerrarSesionExpirada = vi.fn();

  beforeEach(() => {
    token.set(null);
    pendingMfaToken.set(null);
    clearPendingMfa.mockClear();
    cerrarSesionExpirada.mockClear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            token,
            pendingMfaToken,
            clearPendingMfa,
            cerrarSesionExpirada,
          },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('adjunta el token principal cuando existe sesión autenticada', async () => {
    token.set('jwt-access');

    const promise = firstValueFrom(http.get('/api/catalogo/libros'));
    const req = httpMock.expectOne('/api/catalogo/libros');
    expect(req.request.headers.get('Authorization')).toBe('Bearer jwt-access');
    req.flush({});
    await promise;
  });

  it('respeta un encabezado Authorization explícito sin sobrescribirlo', async () => {
    token.set('jwt-access');

    const promise = firstValueFrom(
      http.post('/api/auth/mfa/setup', {}, { headers: { Authorization: 'Bearer explicit-token' } }),
    );
    const req = httpMock.expectOne('/api/auth/mfa/setup');
    expect(req.request.headers.get('Authorization')).toBe('Bearer explicit-token');
    req.flush({});
    await promise;
  });

  it('adjunta pendingMfaToken solo en /auth/mfa/(setup|activate|login) cuando no hay sesión completa', async () => {
    pendingMfaToken.set('temp-mfa-token');

    for (const url of ['/api/auth/mfa/setup', '/api/auth/mfa/activate', '/api/auth/mfa/login']) {
      const p = firstValueFrom(http.post(url, {}));
      const req = httpMock.expectOne(url);
      expect(req.request.headers.get('Authorization')).toBe('Bearer temp-mfa-token');
      req.flush({});
      await p;
    }

    const other = firstValueFrom(http.get('/api/catalogo/libros'));
    const otherReq = httpMock.expectOne('/api/catalogo/libros');
    expect(otherReq.request.headers.has('Authorization')).toBe(false);
    otherReq.flush({});
    await other;
  });

  it('conserva pendingMfaToken ante 401 por código inválido en /auth/mfa/login', async () => {
    pendingMfaToken.set('temp-mfa-token');

    const promise = firstValueFrom(http.post('/api/auth/mfa/login', { codigo: '000000' }));
    const req = httpMock.expectOne('/api/auth/mfa/login');
    req.flush(
      { statusCode: 401, message: 'Código de verificación inválido.' },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(promise).rejects.toMatchObject({ status: 401 });
    expect(clearPendingMfa).not.toHaveBeenCalled();
    expect(pendingMfaToken()).toBe('temp-mfa-token');
  });

  it('limpia pendingMfaToken ante 401 por token temporal expirado en /auth/mfa/login o /auth/mfa/setup', async () => {
    pendingMfaToken.set('expired-temp-token');

    const loginPromise = firstValueFrom(http.post('/api/auth/mfa/login', { codigo: '123456' }));
    const loginReq = httpMock.expectOne('/api/auth/mfa/login');
    loginReq.flush(
      { statusCode: 401, message: 'Token inválido o expirado.' },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(loginPromise).rejects.toMatchObject({ status: 401 });
    expect(clearPendingMfa).toHaveBeenCalledTimes(1);
    expect(pendingMfaToken()).toBeNull();

    pendingMfaToken.set('expired-setup-token');
    const setupPromise = firstValueFrom(http.post('/api/auth/mfa/setup', {}));
    const setupReq = httpMock.expectOne('/api/auth/mfa/setup');
    setupReq.flush(
      { statusCode: 401, message: 'Unauthorized' },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(setupPromise).rejects.toMatchObject({ status: 401 });
    expect(clearPendingMfa).toHaveBeenCalledTimes(2);
    expect(pendingMfaToken()).toBeNull();
  });

  describe('401 con el token de sesión', () => {
    async function responder401(url: string, metodo: 'GET' | 'POST' = 'GET'): Promise<void> {
      const promesa = firstValueFrom(metodo === 'GET' ? http.get(url) : http.post(url, {}));
      httpMock
        .expectOne(url)
        .flush(
          { statusCode: 401, message: 'Unauthorized' },
          { status: 401, statusText: 'Unauthorized' },
        );
      await expect(promesa).rejects.toMatchObject({ status: 401 });
    }

    it('cierra la sesión por expiración y propaga el error', async () => {
      token.set('jwt-access');

      await responder401('/api/prestamos');

      expect(cerrarSesionExpirada).toHaveBeenCalledTimes(1);
      expect(cerrarSesionExpirada).toHaveBeenCalledWith(expect.any(String), 'expirada');
    });

    it('marca motivo revocada cuando el backend informa que la sesión fue cerrada', async () => {
      token.set('jwt-access');

      const promesa = firstValueFrom(http.get('/api/prestamos'));
      httpMock
        .expectOne('/api/prestamos')
        .flush(
          { statusCode: 401, message: 'La sesión fue cerrada. Inicia sesión nuevamente.' },
          { status: 401, statusText: 'Unauthorized' },
        );
      await expect(promesa).rejects.toMatchObject({ status: 401 });

      expect(cerrarSesionExpirada).toHaveBeenCalledTimes(1);
      expect(cerrarSesionExpirada).toHaveBeenCalledWith(expect.any(String), 'revocada');
    });

    it('no interviene en login, logout, MFA ni recuperación de contraseña', async () => {
      token.set('jwt-access');

      await responder401('/api/auth/login', 'POST');
      await responder401('/api/auth/logout', 'POST');
      await responder401('/api/auth/mfa/step-up', 'POST');
      await responder401('/api/auth/password/solicitar', 'POST');

      expect(cerrarSesionExpirada).not.toHaveBeenCalled();
    });

    it('no interviene si la petición no llevaba token de sesión', async () => {
      await responder401('/api/catalogo/libros');

      expect(cerrarSesionExpirada).not.toHaveBeenCalled();
    });

    it('ignora el 401 de una petición hecha con un token anterior al inicio de sesión actual', async () => {
      token.set('jwt-viejo');
      const promesa = firstValueFrom(http.get('/api/prestamos'));
      const req = httpMock.expectOne('/api/prestamos');
      token.set('jwt-nuevo');

      req.flush({}, { status: 401, statusText: 'Unauthorized' });

      await expect(promesa).rejects.toMatchObject({ status: 401 });
      expect(cerrarSesionExpirada).not.toHaveBeenCalled();
    });

    it('no confunde 403 con sesión expirada', async () => {
      token.set('jwt-access');
      const promesa = firstValueFrom(http.get('/api/usuarios'));
      httpMock.expectOne('/api/usuarios').flush({}, { status: 403, statusText: 'Forbidden' });

      await expect(promesa).rejects.toMatchObject({ status: 403 });
      expect(cerrarSesionExpirada).not.toHaveBeenCalled();
    });
  });
});
