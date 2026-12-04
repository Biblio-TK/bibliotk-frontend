import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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

  beforeEach(() => {
    token.set(null);
    pendingMfaToken.set(null);
    clearPendingMfa.mockClear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            token,
            pendingMfaToken,
            clearPendingMfa,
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
});
