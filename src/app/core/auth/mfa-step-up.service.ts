import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api/api';
import { mfaEstado } from '../api/fn/auth-mfa/mfa-estado';
import { mfaStepUp } from '../api/fn/auth-mfa/mfa-step-up';
import type { MfaEstadoResponseDto } from '../api/models/mfa-estado-response-dto';
import type { MfaStepUpDto } from '../api/models/mfa-step-up-dto';
import {
  MfaCanceladoError,
  codigoDeError,
  estadoHttpDeError,
  mensajeDeError,
} from '../services/api-error.util';
import { AuthService } from './auth.service';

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
  SESION_REVOCAR: 'Cerrar sesión remota',
  USUARIO_SESIONES_REVOCAR: 'Forzar cierre de sesiones de usuario',
  PREGUNTA_SEGURIDAD_CONFIGURAR: 'Configurar pregunta de seguridad',
};

export function etiquetaParaAccionMfa(accion: AccionMfaStepUp): string {
  return ETIQUETAS_ACCION[accion];
}

@Injectable({
  providedIn: 'root',
})
export class MfaStepUpService {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService, { optional: true });
  private readonly router = inject(Router, { optional: true });

  private readonly cola: EntradaColaStepUp[] = [];
  private entradaActiva: EntradaColaStepUp | null = null;
  private habiaUsuarioAutenticado = false;

  readonly estadoMfa = signal<MfaEstadoResponseDto | null>(null);
  readonly cargandoEstadoMfa = signal<boolean>(false);
  readonly mfaHabilitado = computed<boolean | null>(() => this.estadoMfa()?.habilitado ?? null);
  readonly mostrarAvisoConfigurarMfa = computed<boolean>(() => {
    const rol = this.authService?.currentUser()?.rol;
    if (rol && rol !== 'ADMIN' && rol !== 'BIBLIOTECARIO') {
      return false;
    }
    const estado = this.estadoMfa();
    return estado !== null && estado.aplicaARol && !estado.habilitado;
  });

  readonly solicitudActiva = signal<SolicitudMfaStepUp | null>(null);
  readonly bloqueoNoConfigurado = signal<SolicitudMfaStepUp | null>(null);
  readonly solicitudNavegarConfiguracion = signal<number>(0);
  readonly modoNoConfigurado = computed(
    () => this.bloqueoNoConfigurado() !== null && this.solicitudActiva() === null,
  );
  readonly visible = computed(
    () => this.solicitudActiva() !== null || this.bloqueoNoConfigurado() !== null,
  );
  readonly verificando = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly bloqueado = signal<boolean>(false);

  constructor() {
    effect(() => {
      const usuario = this.authService?.currentUser() ?? null;
      if (usuario) {
        this.habiaUsuarioAutenticado = true;
        return;
      }
      if (this.habiaUsuarioAutenticado) {
        this.habiaUsuarioAutenticado = false;
        this.estadoMfa.set(null);
        this.bloqueoNoConfigurado.set(null);
      }
    });
  }

  sincronizarEstadoMfa(estado: MfaEstadoResponseDto | null): void {
    this.estadoMfa.set(estado);
    if (estado?.habilitado) {
      this.bloqueoNoConfigurado.set(null);
    }
  }

  async cargarEstadoMfa(forzar = false): Promise<MfaEstadoResponseDto | null> {
    if (!forzar && this.estadoMfa() !== null) {
      return this.estadoMfa();
    }

    const rol = this.authService?.currentUser()?.rol;
    if (this.authService && rol !== 'ADMIN' && rol !== 'BIBLIOTECARIO') {
      this.estadoMfa.set(null);
      return null;
    }

    this.cargandoEstadoMfa.set(true);
    try {
      const respuesta = await this.api.invoke(mfaEstado);
      this.sincronizarEstadoMfa(respuesta);
      return respuesta;
    } catch {
      return this.estadoMfa();
    } finally {
      this.cargandoEstadoMfa.set(false);
    }
  }

  rutaConfiguracionMfa(): string {
    return this.authService?.currentUser()?.rol === 'ADMIN'
      ? '/admin'
      : '/bibliotecario/configuracion';
  }

  notificarMfaNoConfigurado(solicitud: SolicitudMfaStepUp): void {
    const actual = this.estadoMfa();
    if (actual === null || actual.habilitado) {
      this.estadoMfa.set({
        habilitado: false,
        obligatorio: false,
        aplicaARol: true,
        fechaActivacion: null,
        codigosRespaldoRestantes: 0,
      });
    }
    this.error.set(null);
    this.bloqueado.set(false);
    this.bloqueoNoConfigurado.set(solicitud);
  }

  cerrarAvisoNoConfigurado(): void {
    this.bloqueoNoConfigurado.set(null);
  }

  async irAConfigurarMfa(): Promise<void> {
    const destino = this.rutaConfiguracionMfa();
    this.bloqueoNoConfigurado.set(null);
    this.solicitudNavegarConfiguracion.update((valor) => valor + 1);

    if (this.router) {
      await this.router.navigateByUrl(destino);
    }

    if (destino === '/admin' && typeof document !== 'undefined') {
      document.getElementById('mfa-seguridad-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }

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
      if (codigoDeError(err) === 'MFA_NOT_CONFIGURED') {
        this.entradaActiva = null;
        this.solicitudActiva.set(null);
        this.error.set(null);
        this.bloqueado.set(false);
        actual.reject(err);
        this.notificarMfaNoConfigurado(actual.solicitud);
        this.activarSiguiente();
        return;
      }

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
