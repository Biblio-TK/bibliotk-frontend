import { HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { codigoDeError, estadoHttpDeError } from '../services/api-error.util';
import {
  type AccionMfaStepUp,
  MfaStepUpService,
  type SolicitudMfaStepUp,
  etiquetaParaAccionMfa,
} from './mfa-step-up.service';

export const MFA_PROOF_HEADER = 'X-MFA-Proof';
export const MFA_STEP_UP_RETRIED = new HttpContextToken<boolean>(() => false);

interface ReglaRutaMfa {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  pattern: RegExp;
  accion: AccionMfaStepUp;
  decodeRecursoId?: boolean;
}

const REGLAS_MFA: readonly ReglaRutaMfa[] = [
  {
    method: 'PATCH',
    pattern: /\/multas\/([^/]+)\/condonar$/,
    accion: 'MULTA_CONDONAR',
  },
  {
    method: 'PATCH',
    pattern: /\/multas\/([^/]+)\/pagar-efectivo$/,
    accion: 'MULTA_PAGO_EFECTIVO',
  },
  {
    method: 'POST',
    pattern: /\/multas\/sancion-material$/,
    accion: 'MULTA_SANCION_MATERIAL',
  },
  {
    method: 'PATCH',
    pattern: /\/multas\/configuracion\/([^/]+)$/,
    accion: 'MULTA_CONFIG',
    decodeRecursoId: true,
  },
  {
    method: 'PATCH',
    pattern: /\/libros\/ejemplares\/([^/]+)\/estado$/,
    accion: 'EJEMPLAR_ESTADO',
  },
  {
    method: 'DELETE',
    pattern: /\/libros\/([^/]+)$/,
    accion: 'LIBRO_BAJA',
  },
  {
    method: 'POST',
    pattern: /\/usuarios\/personal$/,
    accion: 'PERSONAL_CREAR',
  },
  {
    method: 'PATCH',
    pattern: /\/usuarios\/personal\/([^/]+)$/,
    accion: 'PERSONAL_EDITAR',
  },
  {
    method: 'DELETE',
    pattern: /\/usuarios\/personal\/([^/]+)$/,
    accion: 'PERSONAL_BAJA',
  },
  {
    method: 'PATCH',
    pattern: /\/usuarios\/([^/]+)\/dictaminar$/,
    accion: 'USUARIO_DICTAMINAR',
  },
  {
    method: 'POST',
    pattern: /\/usuarios\/([^/]+)\/credencial\/regenerar$/,
    accion: 'USUARIO_CREDENCIAL_REGENERAR',
  },
  {
    method: 'DELETE',
    pattern: /\/usuarios\/([^/]+)\/sesiones$/,
    accion: 'USUARIO_SESIONES_REVOCAR',
  },
  {
    method: 'DELETE',
    pattern: /\/usuarios\/(?!personal$)([^/]+)$/,
    accion: 'USUARIO_BAJA',
  },
  {
    method: 'POST',
    pattern: /\/auth\/mfa\/usuarios\/([^/]+)\/reset$/,
    accion: 'MFA_RESET_USUARIO',
  },
  {
    method: 'POST',
    pattern: /\/auth\/mfa\/codigos-respaldo\/regenerar$/,
    accion: 'MFA_CODIGOS_RESPALDO',
  },
  {
    method: 'POST',
    pattern: /\/auth\/sesiones\/cerrar-otras$/,
    accion: 'SESION_REVOCAR',
  },
  {
    method: 'DELETE',
    pattern: /\/auth\/sesiones\/([^/]+)$/,
    accion: 'SESION_REVOCAR',
  },
  {
    method: 'PUT',
    pattern: /\/auth\/pregunta-seguridad$/,
    accion: 'PREGUNTA_SEGURIDAD_CONFIGURAR',
  },
];

function extraerPathnameNormalizado(url: string): string {
  const sinQueryNiHash = url.split(/[?#]/, 1)[0] ?? '';
  let pathname = sinQueryNiHash;

  if (/^https?:\/\//i.test(sinQueryNiHash)) {
    try {
      pathname = new URL(sinQueryNiHash).pathname;
    } catch {
      pathname = sinQueryNiHash;
    }
  }

  return pathname.replace(/\/+$/, '');
}

/** Mapea `(method, url)` a la acción `X-MFA-Proof` esperada por el backend. */
export function resolverAccionMfaStepUp(method: string, url: string): SolicitudMfaStepUp | null {
  const metodo = method.trim().toUpperCase();
  const pathname = extraerPathnameNormalizado(url);
  if (!pathname) {
    return null;
  }

  for (const regla of REGLAS_MFA) {
    if (regla.method !== metodo) {
      continue;
    }

    const match = regla.pattern.exec(pathname);
    if (!match) {
      continue;
    }

    const rawId = match[1];
    const recursoId = rawId
      ? regla.decodeRecursoId
        ? decodeURIComponent(rawId)
        : rawId
      : undefined;

    return {
      accion: regla.accion,
      ...(recursoId ? { recursoId } : {}),
      etiquetaAmigable: etiquetaParaAccionMfa(regla.accion),
    };
  }

  return null;
}

export const mfaStepUpInterceptor: HttpInterceptorFn = (req, next) => {
  const stepUpService = inject(MfaStepUpService);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (estadoHttpDeError(error) === 403 && codigoDeError(error) === 'MFA_NOT_CONFIGURED') {
        const solicitud = resolverAccionMfaStepUp(req.method, req.url);
        stepUpService.notificarMfaNoConfigurado(
          solicitud ?? {
            accion: 'MFA_CODIGOS_RESPALDO',
            etiquetaAmigable: 'Operación administrativa sensible',
          },
        );
        return throwError(() => error);
      }

      const esMfaRequerido =
        estadoHttpDeError(error) === 403 && codigoDeError(error) === 'MFA_REQUIRED';

      if (
        !esMfaRequerido ||
        req.context.get(MFA_STEP_UP_RETRIED) ||
        req.headers.has(MFA_PROOF_HEADER)
      ) {
        return throwError(() => error);
      }

      const solicitud = resolverAccionMfaStepUp(req.method, req.url);
      if (!solicitud) {
        return throwError(() => error);
      }

      return from(
        stepUpService.solicitarPrueba(
          solicitud.accion,
          solicitud.recursoId,
          solicitud.etiquetaAmigable,
        ),
      ).pipe(
        switchMap((proof) => {
          const retriedReq = req.clone({
            setHeaders: {
              [MFA_PROOF_HEADER]: proof,
            },
            context: req.context.set(MFA_STEP_UP_RETRIED, true),
          });
          return next(retriedReq);
        }),
      );
    }),
  );
};
