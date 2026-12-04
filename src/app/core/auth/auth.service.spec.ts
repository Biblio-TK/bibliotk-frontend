import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../api/api';
import { login } from '../api/fn/auth/login';
import { mfaActivate } from '../api/fn/auth-mfa/mfa-activate';
import { mfaLogin } from '../api/fn/auth-mfa/mfa-login';
import { mfaSetup } from '../api/fn/auth-mfa/mfa-setup';
import { LoginResponseDto } from '../api/models/login-response-dto';
import { MfaActivarResponseDto } from '../api/models/mfa-activar-response-dto';
import { UserProfileDto } from '../api/models/user-profile-dto';
import { AuthService } from './auth.service';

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

describe('AuthService', () => {
  const invoke = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    invoke.mockReset();

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Api, useValue: { invoke } }],
    });
  });

  it('persiste la sesión directa en localStorage cuando rememberMe=true y en sessionStorage cuando rememberMe=false', async () => {
    const service = TestBed.inject(AuthService);
    const lector = crearUsuario('LECTOR');
    const resp: LoginResponseDto = {
      accessToken: 'jwt-lector',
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
    expect(localStorage.getItem('bibliotk_token')).toBe('jwt-lector');
    expect(sessionStorage.getItem('bibliotk_token')).toBeNull();

    service.logout();
    invoke.mockResolvedValueOnce(resp);
    await service.login({ identifier: lector.email, password: 'secret' }, false);

    expect(sessionStorage.getItem('bibliotk_token')).toBe('jwt-lector');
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
});
