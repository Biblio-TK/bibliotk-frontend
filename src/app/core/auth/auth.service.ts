import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api/api';
import { login } from '../api/fn/auth/login';
import { LoginDto } from '../api/models/login-dto';
import { LoginResponseDto } from '../api/models/login-response-dto';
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

  async login(credentials: LoginDto, rememberMe = false): Promise<LoginResponseDto> {
    const response = await this.api.invoke(login, { body: credentials });

    this.token.set(response.accessToken);
    this.currentUser.set(response.user);

    this.setItem(TOKEN_KEY, response.accessToken, rememberMe);
    this.setItem(USER_KEY, JSON.stringify(response.user), rememberMe);

    return response;
  }

  logout(returnUrl?: string): void {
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
