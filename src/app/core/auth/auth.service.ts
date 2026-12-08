import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api/api';
import { getProfile } from '../api/fn/auth/get-profile';
import { login } from '../api/fn/auth/login';
import { logout as logoutEnServidor } from '../api/fn/auth/logout';
import { mfaActivate } from '../api/fn/auth-mfa/mfa-activate';
import { mfaLogin } from '../api/fn/auth-mfa/mfa-login';
import { mfaSetup } from '../api/fn/auth-mfa/mfa-setup';
import { LoginDto } from '../api/models/login-dto';
import { LoginResponseDto } from '../api/models/login-response-dto';
import { MfaActivarResponseDto } from '../api/models/mfa-activar-response-dto';
import { MfaSetupResponseDto } from '../api/models/mfa-setup-response-dto';
import { MfaVerificarDto } from '../api/models/mfa-verificar-dto';
import { UserProfileDto } from '../api/models/user-profile-dto';
import { estadoHttpDeError, mensajeDeError } from '../services/api-error.util';
import { esTokenVigente, expiracionTokenMs, leerPayloadJwt } from './jwt.util';

const TOKEN_KEY = 'bibliotk_token';
const USER_KEY = 'bibliotk_user';
/** Límite de `setTimeout` (~24.8 días); un plazo mayor se reprograma al recargar. */
const MAX_TIMEOUT_MS = 2_147_483_647;

export type MotivoCierreSesion = 'expirada' | 'revocada' | 'cuenta-inactiva';
export type RolSesion = 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR';

export interface OpcionesLogout {
  /** Se muestra en `/login?sesion=<motivo>`. */
  motivo?: MotivoCierreSesion;
  returnUrl?: string;
}

/** Distingue un 401 por cierre/revocación remota frente a la expiración normal del JWT. */
export function esErrorDeSesionRevocada(error: unknown): boolean {
  const mensaje = mensajeDeError(error, '');
  return /fue cerrada|fue invalidada|revocad/i.test(mensaje);
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  readonly token = signal<string | null>(this.getInitialToken());
  readonly currentUser = signal<UserProfileDto | null>(this.getInitialUser());
  /** Sesión con un token cuyo `exp` sigue en el futuro (al momento de cambiar el token). */
  readonly isAuthenticated = computed(() => esTokenVigente(this.token()));

  /** Token temporal de MFA mantenido únicamente en memoria hasta completar el segundo factor. */
  readonly pendingMfaToken = signal<string | null>(null);
  readonly pendingMfaRememberMe = signal<boolean>(false);

  /** Evita varias redirecciones cuando muchas peticiones reciben 401 a la vez. */
  private cerrandoPorExpiracion = false;

  constructor() {
    // Cierra la sesión justo cuando vence el token, aunque el usuario no haga peticiones.
    effect((onCleanup) => {
      const expiracion = expiracionTokenMs(this.token());
      if (expiracion === null) {
        return;
      }
      const temporizador = setTimeout(
        () => this.cerrarSesionExpirada(this.urlActual()),
        Math.min(Math.max(expiracion - Date.now(), 0), MAX_TIMEOUT_MS),
      );
      onCleanup(() => clearTimeout(temporizador));
    });
  }

  /** Comprueba la vigencia contra la hora actual (los guards la usan en cada navegación). */
  sesionVigente(): boolean {
    return esTokenVigente(this.token());
  }

  /** Rol firmado por el servidor dentro del JWT; ignora el usuario guardado en el storage. */
  rolDeSesion(): RolSesion | null {
    return leerPayloadJwt(this.token())?.rol ?? null;
  }

  async login(credentials: LoginDto, rememberMe = false): Promise<LoginResponseDto> {
    const response = await this.api.invoke(login, { body: credentials });

    if ((response.mfaRequired || response.mfaSetupRequired) && response.mfaToken) {
      this.pendingMfaToken.set(response.mfaToken);
      this.pendingMfaRememberMe.set(rememberMe);
      return response;
    }

    if (response.accessToken && response.user) {
      this.clearPendingMfa();
      this.persistSession(response.accessToken, response.user, rememberMe);
      return response;
    }

    throw new Error('Respuesta de autenticación incompleta.');
  }

  async completeMfaLogin(payload: MfaVerificarDto): Promise<LoginResponseDto> {
    if (!this.pendingMfaToken()) {
      throw new Error('La sesión de verificación MFA expiró. Inicia sesión nuevamente.');
    }

    const response = await this.api.invoke(mfaLogin, { body: payload });

    if (response.accessToken && response.user) {
      const rememberMe = this.pendingMfaRememberMe();
      this.persistSession(response.accessToken, response.user, rememberMe);
      this.clearPendingMfa();
      return response;
    }

    throw new Error('Respuesta de verificación MFA incompleta.');
  }

  async startMfaSetup(): Promise<MfaSetupResponseDto> {
    if (!this.pendingMfaToken() && !this.token()) {
      throw new Error('La sesión de enrolamiento MFA expiró. Inicia sesión nuevamente.');
    }

    return this.api.invoke(mfaSetup);
  }

  async activateMfa(codigo: string): Promise<MfaActivarResponseDto> {
    const hasPendingToken = !!this.pendingMfaToken();
    if (!hasPendingToken && !this.token()) {
      throw new Error('La sesión de enrolamiento MFA expiró. Inicia sesión nuevamente.');
    }

    const response = await this.api.invoke(mfaActivate, { body: { codigo } });

    if (response.accessToken && response.user) {
      const rememberMe = hasPendingToken
        ? this.pendingMfaRememberMe()
        : this.isStoredInLocalStorage();
      this.persistSession(response.accessToken, response.user, rememberMe);
      this.clearPendingMfa();
    }

    return response;
  }

  clearPendingMfa(): void {
    this.pendingMfaToken.set(null);
    this.pendingMfaRememberMe.set(false);
  }

  logout(opciones?: string | OpcionesLogout): void {
    const { motivo, returnUrl } =
      typeof opciones === 'string' ? { motivo: undefined, returnUrl: opciones } : (opciones ?? {});

    if (this.token() && motivo !== 'expirada' && motivo !== 'revocada') {
      try {
        void Promise.resolve(this.api.invoke(logoutEnServidor)).catch(() => undefined);
      } catch {
        // Sin red o fallo síncrono: no bloquear la limpieza local de la sesión
      }
    }

    this.limpiarSesion();

    const queryParams: Record<string, string> = {};
    if (motivo) {
      queryParams['sesion'] = motivo;
    }
    if (returnUrl && !returnUrl.startsWith('/login')) {
      queryParams['returnUrl'] = returnUrl;
    }
    void this.router
      .navigate(['/login'], Object.keys(queryParams).length ? { queryParams } : {})
      .catch(() => false);
  }

  /** Borra la sesión de memoria y del storage sin navegar (los guards devuelven su propia ruta). */
  limpiarSesion(): void {
    this.clearPendingMfa();
    this.token.set(null);
    this.currentUser.set(null);
    this.removeItem(TOKEN_KEY);
    this.removeItem(USER_KEY);
  }

  /**
   * Cierra la sesión vencida o revocada y lleva a `/login?sesion=expirada|revocada`. Solo la primera
   * llamada redirige; las siguientes (otras peticiones con 401 en paralelo) se ignoran hasta el próximo login.
   */
  cerrarSesionExpirada(returnUrl?: string, motivo: 'expirada' | 'revocada' = 'expirada'): void {
    if (this.cerrandoPorExpiracion) {
      return;
    }
    this.cerrandoPorExpiracion = true;
    this.logout({ motivo, returnUrl });
  }

  /**
   * Revalida la sesión guardada con `GET /auth/me` y reemplaza el usuario del storage por el que
   * devuelve el servidor. Sin red conserva la sesión para no romper el modo offline.
   */
  async revalidarSesion(): Promise<void> {
    if (!this.sesionVigente()) {
      return;
    }

    let perfil: UserProfileDto;
    try {
      perfil = await this.api.invoke(getProfile);
    } catch (error: unknown) {
      if (estadoHttpDeError(error) === 401) {
        this.cerrarSesionExpirada(
          this.urlActual(),
          esErrorDeSesionRevocada(error) ? 'revocada' : 'expirada',
        );
      }
      return;
    }

    if (perfil.estado !== 'ACTIVO') {
      this.logout({ motivo: 'cuenta-inactiva' });
      return;
    }

    this.currentUser.set(perfil);
    this.setItem(USER_KEY, JSON.stringify(perfil), this.isStoredInLocalStorage());
  }

  getRedirectUrlForRole(rol?: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR' | null): string {
    switch (rol) {
      case 'ADMIN':
        return '/admin';
      case 'BIBLIOTECARIO':
        return '/bibliotecario';
      case 'LECTOR':
      default:
        return '/lector';
    }
  }

  private urlActual(): string {
    const url = this.router.url;
    if (url === '/' && typeof location !== 'undefined') {
      return `${location.pathname}${location.search}`;
    }
    return url;
  }

  private persistSession(accessToken: string, user: UserProfileDto, rememberMe: boolean): void {
    this.cerrandoPorExpiracion = false;
    this.token.set(accessToken);
    this.currentUser.set(user);
    this.removeItem(TOKEN_KEY);
    this.removeItem(USER_KEY);
    this.setItem(TOKEN_KEY, accessToken, rememberMe);
    this.setItem(USER_KEY, JSON.stringify(user), rememberMe);
  }

  private isStoredInLocalStorage(): boolean {
    if (!this.isStorageAvailable()) return false;
    try {
      return localStorage.getItem(TOKEN_KEY) !== null;
    } catch {
      return false;
    }
  }

  private isStorageAvailable(): boolean {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  }

  private getItem(key: string): string | null {
    if (!this.isStorageAvailable()) return null;
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private setItem(key: string, value: string, remember: boolean): void {
    if (!this.isStorageAvailable()) return;
    try {
      const storage = remember ? localStorage : sessionStorage;
      storage.setItem(key, value);
    } catch {
      // Ignorar fallos de cuota o privacidad
    }
  }

  private removeItem(key: string): void {
    if (!this.isStorageAvailable()) return;
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      // Ignorar
    }
  }

  private getInitialToken(): string | null {
    return this.getItem(TOKEN_KEY);
  }

  private getInitialUser(): UserProfileDto | null {
    const raw = this.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as UserProfileDto;
    } catch {
      return null;
    }
  }
}
