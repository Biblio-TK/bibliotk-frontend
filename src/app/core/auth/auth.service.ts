import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api/api';
import { login } from '../api/fn/auth/login';
import { mfaActivate } from '../api/fn/auth-mfa/mfa-activate';
import { mfaLogin } from '../api/fn/auth-mfa/mfa-login';
import { mfaSetup } from '../api/fn/auth-mfa/mfa-setup';
import { LoginDto } from '../api/models/login-dto';
import { LoginResponseDto } from '../api/models/login-response-dto';
import { MfaActivarResponseDto } from '../api/models/mfa-activar-response-dto';
import { MfaSetupResponseDto } from '../api/models/mfa-setup-response-dto';
import { MfaVerificarDto } from '../api/models/mfa-verificar-dto';
import { UserProfileDto } from '../api/models/user-profile-dto';

const TOKEN_KEY = 'bibliotk_token';
const USER_KEY = 'bibliotk_user';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  readonly token = signal<string | null>(this.getInitialToken());
  readonly currentUser = signal<UserProfileDto | null>(this.getInitialUser());
  readonly isAuthenticated = computed(() => !!this.token());

  /** Token temporal de MFA mantenido únicamente en memoria hasta completar el segundo factor. */
  readonly pendingMfaToken = signal<string | null>(null);
  readonly pendingMfaRememberMe = signal<boolean>(false);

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

  logout(returnUrl?: string): void {
    this.clearPendingMfa();
    this.token.set(null);
    this.currentUser.set(null);
    this.removeItem(TOKEN_KEY);
    this.removeItem(USER_KEY);
    void this.router.navigate(['/login'], returnUrl ? { queryParams: { returnUrl } } : {});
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

  private persistSession(accessToken: string, user: UserProfileDto, rememberMe: boolean): void {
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
