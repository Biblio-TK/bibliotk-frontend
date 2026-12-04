import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { estadoHttpDeError, mensajeDeError } from '../services/api-error.util';
import { AuthService } from './auth.service';

const MFA_TEMP_TOKEN_URL_RE = /\/auth\/mfa\/(setup|activate|login)(?:\?|$)/;

function esErrorDeTokenMfaExpirado(url: string, error: unknown): boolean {
  if (/\/auth\/mfa\/setup(?:\?|$)/.test(url)) {
    return true;
  }

  const msg = mensajeDeError(error, '');
  return /token/i.test(msg) && !/c[óo]digo/i.test(msg);
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has('Authorization')) {
    return next(req);
  }

  const authService = inject(AuthService);
  const token = authService.token();

  if (token) {
    const authReq = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
    return next(authReq);
  }

  const pendingMfaToken = authService.pendingMfaToken();
  if (pendingMfaToken && MFA_TEMP_TOKEN_URL_RE.test(req.url)) {
    const mfaReq = req.clone({
      setHeaders: {
        Authorization: `Bearer ${pendingMfaToken}`,
      },
    });
    return next(mfaReq).pipe(
      catchError((error: unknown) => {
        if (estadoHttpDeError(error) === 401 && esErrorDeTokenMfaExpirado(req.url, error)) {
          authService.clearPendingMfa();
        }
        return throwError(() => error);
      }),
    );
  }

  return next(req);
};
