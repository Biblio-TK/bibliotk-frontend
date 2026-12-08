import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Api } from '../api/api';
import { login } from '../api/fn/auth/login';
import { logout as logoutEnServidor } from '../api/fn/auth/logout';
import { mfaActivate } from '../api/fn/auth-mfa/mfa-activate';
import { mfaLogin } from '../api/fn/auth-mfa/mfa-login';
import { mfaSetup } from '../api/fn/auth-mfa/mfa-setup';
import { getProfile } from '../api/fn/auth/get-profile';
import { LoginResponseDto } from '../api/models/login-response-dto';
import { MfaActivarResponseDto } from '../api/models/mfa-activar-response-dto';
import { UserProfileDto } from '../api/models/user-profile-dto';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { crearJwtDePrueba } from './testing/jwt.fixture';

const UNA_HORA_S = 3600;

function jwtVigente(rol: UserProfileDto['rol'] = 'LECTOR', segundos = UNA_HORA_S): string {
  return crearJwtDePrueba({
    sub: 'user-1',
    rol,
    exp: Math.floor(Date.now() / 1000) + segundos,
  });
}

function jwtVencido(rol: UserProfileDto['rol'] = 'LECTOR'): string {
  return crearJwtDePrueba({ sub: 'user-1', rol, exp: Math.floor(Date.now() / 1000) - 60 });
}

function crearUsuario(rol: UserProfileDto['rol'] = 'BIBLIOTECARIO'): UserProfileDto {
  return {
    id: 'user-1',
    matriculaOIdentificador: 'EMP-001',
    nombre: 'Laura',
    apellidos: 'Mendoza',
    email: 'laura@bibliotk.utt.edu.mx',
    telefono: null,
    fotografiaUrl: '/assets/images/avatar-placeholder.webp',
    carreraOArea: 'Biblioteca Central',
    rol,
    estado: 'ACTIVO',
    limiteLibros: 5,
    diasPrestamo: 14,
    ultimoAcceso: '2026-12-04T00:00:00.000Z',
  };
}

function crearStorageEnMemoria(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    key: (index: number): string | null => Array.from(store.keys())[index] ?? null,
    getItem: (key: string): string | null => store.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      store.set(key, value);
    },
    removeItem: (key: string): void => {
      store.delete(key);
    },
    clear: (): void => {
      store.clear();
    },
  };
}

describe('AuthService', () => {
  const invoke = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('localStorage', crearStorageEnMemoria());
    vi.stubGlobal('sessionStorage', crearStorageEnMemoria());
    invoke.mockReset();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        { provide: Api, useValue: { invoke } },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persiste la sesión directa en localStorage cuando rememberMe=true y en sessionStorage cuando rememberMe=false', async () => {
    const service = TestBed.inject(AuthService);
    const lector = crearUsuario('LECTOR');
    const jwtLector = jwtVigente('LECTOR');
    const resp: LoginResponseDto = {
      accessToken: jwtLector,
      tokenType: 'Bearer',
      expiresIn: 28800,
      user: lector,
    };

    invoke.mockResolvedValueOnce(resp);
    await service.login({ identifier: lector.email, password: 'secret' }, true);

    expect(invoke).toHaveBeenCalledWith(login, {
      body: { identifier: lector.email, password: 'secret' },
    });
    expect(service.isAuthenticated()).toBe(true);
    expect(service.pendingMfaToken()).toBeNull();
    expect(localStorage.getItem('bibliotk_token')).toBe(jwtLector);
    expect(sessionStorage.getItem('bibliotk_token')).toBeNull();

    service.logout();
    invoke.mockResolvedValueOnce(resp);
    await service.login({ identifier: lector.email, password: 'secret' }, false);

    expect(sessionStorage.getItem('bibliotk_token')).toBe(jwtLector);
    expect(localStorage.getItem('bibliotk_token')).toBeNull();
  });

  it('mantiene pendingMfaToken solo en memoria cuando login responde mfaRequired', async () => {
    const service = TestBed.inject(AuthService);
    invoke.mockResolvedValueOnce({
      mfaRequired: true,
      mfaToken: 'temp-mfa-login-token',
      tokenType: 'Bearer',
      expiresIn: 300,
    } satisfies LoginResponseDto);

    const response = await service.login(
      { identifier: 'admin@bibliotk.utt.edu.mx', password: 'secret' },
      true,
    );

    expect(response.mfaRequired).toBe(true);
    expect(service.pendingMfaToken()).toBe('temp-mfa-login-token');
    expect(service.pendingMfaRememberMe()).toBe(true);
    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('bibliotk_token')).toBeNull();
    expect(sessionStorage.getItem('bibliotk_token')).toBeNull();
  });

  it('completa el login MFA respetando pendingMfaRememberMe y limpia el token temporal', async () => {
    const service = TestBed.inject(AuthService);
    const admin = crearUsuario('ADMIN');
    invoke
      .mockResolvedValueOnce({
        mfaRequired: true,
        mfaToken: 'temp-mfa-login-token',
        tokenType: 'Bearer',
        expiresIn: 300,
      } satisfies LoginResponseDto)
      .mockResolvedValueOnce({
        accessToken: 'jwt-admin-final',
        tokenType: 'Bearer',
        expiresIn: 28800,
        user: admin,
      } satisfies LoginResponseDto);

    await service.login({ identifier: admin.email, password: 'secret' }, false);
    await service.completeMfaLogin({ codigo: '123456' });

    expect(invoke).toHaveBeenNthCalledWith(2, mfaLogin, {
      body: { codigo: '123456' },
    });
    expect(service.pendingMfaToken()).toBeNull();
    expect(service.pendingMfaRememberMe()).toBe(false);
    expect(service.token()).toBe('jwt-admin-final');
    expect(service.currentUser()?.rol).toBe('ADMIN');
    expect(sessionStorage.getItem('bibliotk_token')).toBe('jwt-admin-final');
    expect(localStorage.getItem('bibliotk_token')).toBeNull();
  });

  it('inicia el enrolamiento MFA y al activar persiste sesión y devuelve códigos de respaldo', async () => {
    const service = TestBed.inject(AuthService);
    const biblio = crearUsuario('BIBLIOTECARIO');
    const codigos = ['AAAAA-11111', 'BBBBB-22222'];

    invoke
      .mockResolvedValueOnce({
        mfaSetupRequired: true,
        mfaToken: 'temp-setup-token',
        tokenType: 'Bearer',
        expiresIn: 300,
      } satisfies LoginResponseDto)
      .mockResolvedValueOnce({
        otpauthUri: 'otpauth://totp/Biblio-TK:laura?secret=JBSWY3DPEHPK3PXP',
        secretoBase32: 'JBSWY3DPEHPK3PXP',
      })
      .mockResolvedValueOnce({
        accessToken: 'jwt-biblio-final',
        tokenType: 'Bearer',
        expiresIn: 28800,
        user: biblio,
        codigosRespaldo: codigos,
      } satisfies MfaActivarResponseDto);

    await service.login({ identifier: biblio.email, password: 'secret' }, true);
    const setup = await service.startMfaSetup();
    const activated = await service.activateMfa('654321');

    expect(setup.secretoBase32).toBe('JBSWY3DPEHPK3PXP');
    expect(invoke).toHaveBeenCalledWith(mfaSetup);
    expect(invoke).toHaveBeenCalledWith(mfaActivate, { body: { codigo: '654321' } });
    expect(activated.codigosRespaldo).toEqual(codigos);
    expect(service.pendingMfaToken()).toBeNull();
    expect(localStorage.getItem('bibliotk_token')).toBe('jwt-biblio-final');
  });

  it('clearPendingMfa y logout limpian tokens en memoria y storage', async () => {
    const service = TestBed.inject(AuthService);
    invoke.mockResolvedValueOnce({
      mfaRequired: true,
      mfaToken: 'temp-token',
      tokenType: 'Bearer',
      expiresIn: 300,
    } satisfies LoginResponseDto);

    await service.login({ identifier: 'admin@bibliotk.utt.edu.mx', password: 'secret' }, true);
    service.clearPendingMfa();
    expect(service.pendingMfaToken()).toBeNull();
    expect(service.pendingMfaRememberMe()).toBe(false);
  });

  describe('vigencia de la sesión', () => {
    function guardarSesion(token: string, usuario = crearUsuario('LECTOR')): void {
      localStorage.setItem('bibliotk_token', token);
      localStorage.setItem('bibliotk_user', JSON.stringify(usuario));
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it('no considera autenticado un token guardado que ya venció', () => {
      guardarSesion(jwtVencido());
      const service = TestBed.inject(AuthService);

      expect(service.token()).not.toBeNull();
      expect(service.isAuthenticated()).toBe(false);
      expect(service.sesionVigente()).toBe(false);
    });

    it('considera autenticado un token vigente', () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);

      expect(service.isAuthenticated()).toBe(true);
      expect(service.sesionVigente()).toBe(true);
    });

    it('toma el rol del token y no el que se edite en el storage', () => {
      guardarSesion(jwtVigente('LECTOR'), { ...crearUsuario('LECTOR'), rol: 'ADMIN' });
      const service = TestBed.inject(AuthService);

      expect(service.rolDeSesion()).toBe('LECTOR');
    });

    it('logout con motivo navega a /login con sesion y returnUrl', () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      service.logout({ motivo: 'expirada', returnUrl: '/lector/prestamos' });

      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { sesion: 'expirada', returnUrl: '/lector/prestamos' },
      });
      expect(service.token()).toBeNull();
      expect(localStorage.getItem('bibliotk_token')).toBeNull();
    });

    it('logout con solo returnUrl conserva el comportamiento anterior', () => {
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      service.logout('/autoprestamo');

      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { returnUrl: '/autoprestamo' },
      });
    });

    it('cierra la sesión automáticamente al llegar el exp del token', () => {
      vi.useFakeTimers();
      guardarSesion(jwtVigente('LECTOR', 120));
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      TestBed.tick();

      vi.advanceTimersByTime(119_000);
      expect(service.token()).not.toBeNull();

      vi.advanceTimersByTime(2_000);
      expect(service.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: expect.objectContaining({ sesion: 'expirada' }),
      });
    });

    it('varias notificaciones de sesión expirada producen una sola redirección', () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      service.cerrarSesionExpirada('/admin');
      service.cerrarSesionExpirada('/admin');
      service.cerrarSesionExpirada('/admin');

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { sesion: 'expirada', returnUrl: '/admin' },
      });
    });

    it('revalida la sesión con /auth/me y reemplaza el usuario guardado', async () => {
      guardarSesion(jwtVigente('LECTOR'), { ...crearUsuario('LECTOR'), rol: 'ADMIN' });
      const service = TestBed.inject(AuthService);
      invoke.mockResolvedValueOnce(crearUsuario('LECTOR'));

      await service.revalidarSesion();

      expect(invoke).toHaveBeenCalledWith(getProfile);
      expect(service.currentUser()?.rol).toBe('LECTOR');
      expect(JSON.parse(localStorage.getItem('bibliotk_user') ?? '{}').rol).toBe('LECTOR');
    });

    it('cierra la sesión si /auth/me responde 401', async () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      invoke.mockRejectedValueOnce({ status: 401, message: 'Unauthorized' });

      await service.revalidarSesion();

      expect(service.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: expect.objectContaining({ sesion: 'expirada' }),
      });
    });

    it('cierra la sesión si la cuenta ya no está activa', async () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      invoke.mockResolvedValueOnce({ ...crearUsuario('LECTOR'), estado: 'SUSPENDIDO' });

      await service.revalidarSesion();

      expect(service.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: expect.objectContaining({ sesion: 'cuenta-inactiva' }),
      });
    });

    it('sin red conserva la sesión guardada (modo offline)', async () => {
      const token = jwtVigente('BIBLIOTECARIO');
      guardarSesion(token, crearUsuario('BIBLIOTECARIO'));
      const service = TestBed.inject(AuthService);
      invoke.mockRejectedValueOnce({ status: 504, message: 'Gateway Timeout' });

      await service.revalidarSesion();

      expect(service.token()).toBe(token);
      expect(service.currentUser()?.rol).toBe('BIBLIOTECARIO');
    });

    it('no consulta /auth/me si no hay sesión vigente', async () => {
      const service = TestBed.inject(AuthService);

      await service.revalidarSesion();

      expect(invoke).not.toHaveBeenCalled();
    });

    it('distingue sesión revocada de sesión expirada cuando /auth/me responde 401 por cierre remoto', async () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      invoke.mockRejectedValueOnce({
        status: 401,
        error: { message: 'La sesión fue cerrada. Inicia sesión nuevamente.' },
      });

      await service.revalidarSesion();

      expect(service.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: expect.objectContaining({ sesion: 'revocada' }),
      });
      expect(invoke).not.toHaveBeenCalledWith(logoutEnServidor);
    });

    it('logout revoca la sesión en el servidor con POST /auth/logout sin bloquear si no hay red', async () => {
      guardarSesion(jwtVigente());
      const service = TestBed.inject(AuthService);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      invoke.mockRejectedValueOnce(new Error('Failed to fetch'));

      service.logout();

      expect(invoke).toHaveBeenCalledWith(logoutEnServidor);
      expect(service.token()).toBeNull();
      expect(localStorage.getItem('bibliotk_token')).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], {});

      await Promise.resolve();
    });
  });

  it('envía Authorization Bearer en POST /auth/logout antes de limpiar el token local', () => {
    TestBed.resetTestingModule();
    const jwt = jwtVigente('LECTOR');
    localStorage.setItem('bibliotk_token', jwt);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    const service = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    service.logout();

    expect(service.token()).toBeNull();
    const req = httpMock.expectOne((r) => r.url.endsWith('/auth/logout') && r.method === 'POST');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${jwt}`);
    req.flush(null, { status: 204, statusText: 'No Content' });
    httpMock.verify();
  });
});
