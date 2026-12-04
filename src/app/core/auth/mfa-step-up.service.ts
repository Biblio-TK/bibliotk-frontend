import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../api/api';
import { mfaStepUp } from '../api/fn/auth-mfa/mfa-step-up';
import type { MfaStepUpDto } from '../api/models/mfa-step-up-dto';
import {
  MfaCanceladoError,
  codigoDeError,
  estadoHttpDeError,
  mensajeDeError,
} from '../services/api-error.util';

export type AccionMfaStepUp = MfaStepUpDto['accion'];

export interface SolicitudMfaStepUp {
  accion: AccionMfaStepUp;
  recursoId?: string;
  etiquetaAmigable: string;
}

interface EntradaColaStepUp {
  solicitud: SolicitudMfaStepUp;
  resolve: (proof: string) => void;
  reject: (error: unknown) => void;
}

const ETIQUETAS_ACCION: Record<AccionMfaStepUp, string> = {
  MULTA_CONDONAR: 'Condonar multa',
  MULTA_PAGO_EFECTIVO: 'Registrar pago en efectivo de multa',
  MULTA_SANCION_MATERIAL: 'Registrar sanción por daño o pérdida',
  MULTA_CONFIG: 'Actualizar tarifa o parámetro de configuración',
  LIBRO_BAJA: 'Dar de baja libro del catálogo',
  EJEMPLAR_ESTADO: 'Modificar estado o baja de ejemplar',
  USUARIO_BAJA: 'Dar de baja cuenta de usuario',
  USUARIO_DICTAMINAR: 'Dictaminar cuenta de usuario',
  USUARIO_CREDENCIAL_REGENERAR: 'Regenerar credencial digital QR',
  PERSONAL_CREAR: 'Registrar nuevo miembro del personal',
  PERSONAL_EDITAR: 'Actualizar datos del personal',
  PERSONAL_BAJA: 'Dar de baja miembro del personal',
  MFA_RESET_USUARIO: 'Reiniciar MFA de otro usuario',
  MFA_CODIGOS_RESPALDO: 'Regenerar códigos de respaldo MFA',
};

export function etiquetaParaAccionMfa(accion: AccionMfaStepUp): string {
  return ETIQUETAS_ACCION[accion];
}

@Injectable({
  providedIn: 'root',
})
export class MfaStepUpService {
  private readonly api = inject(Api);

  private readonly cola: EntradaColaStepUp[] = [];
  private entradaActiva: EntradaColaStepUp | null = null;

  readonly solicitudActiva = signal<SolicitudMfaStepUp | null>(null);
  readonly visible = computed(() => this.solicitudActiva() !== null);
  readonly verificando = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly bloqueado = signal<boolean>(false);

  solicitarPrueba(
    accion: AccionMfaStepUp,
    recursoId?: string,
    etiquetaAmigable?: string,
  ): Promise<string> {
    const solicitud: SolicitudMfaStepUp = {
      accion,
      ...(recursoId ? { recursoId } : {}),
      etiquetaAmigable: etiquetaAmigable?.trim() || etiquetaParaAccionMfa(accion),
    };

    return new Promise<string>((resolve, reject) => {
      this.cola.push({ solicitud, resolve, reject });
      if (!this.entradaActiva) {
        this.activarSiguiente();
      }
    });
  }

  async confirmar(credencial: { codigo?: string; codigoRespaldo?: string }): Promise<void> {
    const actual = this.entradaActiva;
    if (!actual || this.verificando() || this.bloqueado()) {
      return;
    }

    const codigo = credencial.codigo?.trim();
    const codigoRespaldo = credencial.codigoRespaldo?.trim();
    if (!codigo && !codigoRespaldo) {
      this.error.set('Ingresa un código TOTP de 6 dígitos o un código de respaldo.');
      return;
    }

    this.verificando.set(true);
    this.error.set(null);

    try {
      const body: MfaStepUpDto = {
        accion: actual.solicitud.accion,
        ...(actual.solicitud.recursoId ? { recursoId: actual.solicitud.recursoId } : {}),
        ...(codigo ? { codigo } : { codigoRespaldo }),
      };
      const respuesta = await this.api.invoke(mfaStepUp, { body });
      if (!respuesta.mfaProof) {
        throw new Error('La respuesta de autorización MFA está incompleta.');
      }

      this.entradaActiva = null;
      this.solicitudActiva.set(null);
      actual.resolve(respuesta.mfaProof);
      this.activarSiguiente();
    } catch (err: unknown) {
      if (codigoDeError(err) === 'MFA_LOCKED') {
        this.bloqueado.set(true);
        this.error.set(
          mensajeDeError(
            err,
            'Verificación MFA bloqueada temporalmente por demasiados intentos fallidos.',
          ),
        );
        return;
      }

      if (estadoHttpDeError(err) === 429) {
        this.error.set(
          'Demasiados intentos en poco tiempo. Espera un momento antes de volver a intentarlo.',
        );
        return;
      }

      this.error.set(mensajeDeError(err, 'Código de verificación inválido.'));
    } finally {
      this.verificando.set(false);
    }
  }

  cancelar(): void {
    const actual = this.entradaActiva;
    if (!actual || this.verificando()) {
      return;
    }

    this.entradaActiva = null;
    this.solicitudActiva.set(null);
    this.error.set(null);
    this.bloqueado.set(false);
    actual.reject(new MfaCanceladoError());
    this.activarSiguiente();
  }

  private activarSiguiente(): void {
    const siguiente = this.cola.shift() ?? null;
    this.entradaActiva = siguiente;
    this.error.set(null);
    this.bloqueado.set(false);
    this.solicitudActiva.set(siguiente ? siguiente.solicitud : null);
  }
}
