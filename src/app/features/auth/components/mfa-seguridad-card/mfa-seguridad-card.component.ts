import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { MFA_QR_GENERATOR } from '../../../../core/auth/mfa-qr.token';
import { MfaStepUpService } from '../../../../core/auth/mfa-step-up.service';
import { mfaActivate } from '../../../../core/api/fn/auth-mfa/mfa-activate';
import { mfaEstado } from '../../../../core/api/fn/auth-mfa/mfa-estado';
import { mfaRegenerarCodigosRespaldo } from '../../../../core/api/fn/auth-mfa/mfa-regenerar-codigos-respaldo';
import { mfaSetup } from '../../../../core/api/fn/auth-mfa/mfa-setup';
import type { MfaEstadoResponseDto } from '../../../../core/api/models/mfa-estado-response-dto';
import {
  codigoDeError,
  esCancelacionMfa,
  estadoHttpDeError,
  mensajeDeError,
} from '../../../../core/services/api-error.util';

@Component({
  selector: 'app-mfa-seguridad-card',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './mfa-seguridad-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MfaSeguridadCardComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly mensajes = inject(MessageService, { optional: true });
  private readonly generarQr = inject(MFA_QR_GENERATOR);
  private readonly stepUpService = inject(MfaStepUpService, { optional: true });

  protected readonly estado = signal<MfaEstadoResponseDto | null>(null);
  protected readonly cargando = signal<boolean>(true);
  protected readonly errorCarga = signal<string | null>(null);

  protected readonly enrolando = signal<boolean>(false);
  protected readonly preparandoQr = signal<boolean>(false);
  protected readonly activando = signal<boolean>(false);
  protected readonly regenerando = signal<boolean>(false);
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly bloqueado = signal<boolean>(false);

  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly secretoBase32 = signal<string | null>(null);
  protected readonly secretoCopiado = signal<boolean>(false);

  protected readonly codigosRespaldo = signal<string[]>([]);
  protected readonly codigosCopiados = signal<boolean>(false);

  protected readonly codigoControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\d{6}$/)],
  });

  protected readonly alertaPocosCodigos = computed(() => {
    const actual = this.estado();
    return Boolean(actual?.habilitado && actual.codigosRespaldoRestantes <= 2);
  });

  ngOnInit(): void {
    void this.cargarEstado();
  }

  protected async cargarEstado(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      const respuesta = await this.api.invoke(mfaEstado);
      this.estado.set(respuesta);
      this.stepUpService?.sincronizarEstadoMfa?.(respuesta);
    } catch (error: unknown) {
      this.estado.set(null);
      this.errorCarga.set(
        mensajeDeError(error, 'No fue posible consultar el estado de seguridad MFA.'),
      );
    } finally {
      this.cargando.set(false);
    }
  }

  protected formatearFecha(fechaIso: string | null | undefined): string {
    if (!fechaIso) {
      return '—';
    }
    const fecha = new Date(fechaIso);
    return Number.isNaN(fecha.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(fecha);
  }

  protected async iniciarEnrolamiento(): Promise<void> {
    if (this.preparandoQr() || this.activando()) {
      return;
    }

    this.enrolando.set(true);
    this.preparandoQr.set(true);
    this.errorAccion.set(null);
    this.bloqueado.set(false);
    this.qrDataUrl.set(null);
    this.secretoBase32.set(null);
    this.secretoCopiado.set(false);
    this.codigoControl.reset('');

    try {
      const setup = await this.api.invoke(mfaSetup);
      const dataUrl = await this.generarQr(setup.otpauthUri, {
        width: 200,
        margin: 1,
      });
      this.secretoBase32.set(setup.secretoBase32);
      this.qrDataUrl.set(dataUrl);
    } catch (error: unknown) {
      this.manejarErrorAccion(error, 'No fue posible generar el código QR de enrolamiento.');
    } finally {
      this.preparandoQr.set(false);
    }
  }

  protected cancelarEnrolamiento(): void {
    if (this.activando()) {
      return;
    }
    this.enrolando.set(false);
    this.qrDataUrl.set(null);
    this.secretoBase32.set(null);
    this.secretoCopiado.set(false);
    this.errorAccion.set(null);
    this.bloqueado.set(false);
    this.codigoControl.reset('');
  }

  protected async confirmarActivacion(): Promise<void> {
    if (this.activando() || this.bloqueado()) {
      return;
    }

    const codigo = this.codigoControl.value.trim();
    if (!/^\d{6}$/.test(codigo)) {
      this.codigoControl.markAsTouched();
      this.errorAccion.set('Ingresa el código TOTP de 6 dígitos para confirmar la activación.');
      return;
    }

    this.activando.set(true);
    this.errorAccion.set(null);

    try {
      const respuesta = await this.api.invoke(mfaActivate, { body: { codigo } });
      this.enrolando.set(false);
      this.qrDataUrl.set(null);
      this.secretoBase32.set(null);
      this.codigoControl.reset('');
      this.codigosRespaldo.set(respuesta.codigosRespaldo);
      this.codigosCopiados.set(false);

      this.mensajes?.add({
        severity: 'success',
        summary: 'MFA activado',
        detail: 'Guarda tus códigos de respaldo en un lugar seguro.',
      });

      await this.cargarEstado();
    } catch (error: unknown) {
      this.manejarErrorAccion(error, 'Código de verificación inválido.');
    } finally {
      this.activando.set(false);
    }
  }

  protected async regenerarCodigos(): Promise<void> {
    if (this.regenerando()) {
      return;
    }

    this.regenerando.set(true);
    this.errorAccion.set(null);

    try {
      const respuesta = await this.api.invoke(mfaRegenerarCodigosRespaldo, {});
      this.codigosRespaldo.set(respuesta.codigosRespaldo);
      this.codigosCopiados.set(false);

      this.mensajes?.add({
        severity: 'success',
        summary: 'Códigos regenerados',
        detail: 'Se generaron 10 nuevos códigos de respaldo; los anteriores quedaron invalidados.',
      });

      await this.cargarEstado();
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      const detalle = mensajeDeError(error, 'No fue posible regenerar los códigos de respaldo.');
      this.errorAccion.set(detalle);
      this.mensajes?.add({
        severity: 'error',
        summary: 'Error al regenerar códigos',
        detail: detalle,
      });
    } finally {
      this.regenerando.set(false);
    }
  }

  protected async copiarSecreto(): Promise<void> {
    const secreto = this.secretoBase32();
    if (!secreto || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(secreto);
      this.secretoCopiado.set(true);
    } catch {
      // Ignorar si el navegador bloquea el portapapeles
    }
  }

  protected async copiarCodigosRespaldo(): Promise<void> {
    const codigos = this.codigosRespaldo();
    if (codigos.length === 0 || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(codigos.join('\n'));
      this.codigosCopiados.set(true);
    } catch {
      // Ignorar si el navegador bloquea el portapapeles
    }
  }

  protected descargarCodigosRespaldo(): void {
    const codigos = this.codigosRespaldo();
    if (codigos.length === 0 || typeof document === 'undefined') {
      return;
    }

    const contenido = [
      'BIBLIO-TK · CÓDIGOS DE RESPALDO MFA',
      'Guarda estos códigos en un lugar seguro. Cada uno es de un solo uso.',
      '',
      ...codigos.map((codigo, index) => `${index + 1}. ${codigo}`),
      '',
    ].join('\n');

    const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'biblio-tk-codigos-respaldo-mfa.txt';
    enlace.click();
    URL.revokeObjectURL(url);
  }

  protected ocultarCodigosRespaldo(): void {
    this.codigosRespaldo.set([]);
    this.codigosCopiados.set(false);
  }

  private manejarErrorAccion(error: unknown, fallback: string): void {
    if (codigoDeError(error) === 'MFA_LOCKED') {
      this.bloqueado.set(true);
      this.errorAccion.set(
        mensajeDeError(
          error,
          'Verificación MFA bloqueada temporalmente por demasiados intentos fallidos.',
        ),
      );
      return;
    }

    if (estadoHttpDeError(error) === 429) {
      this.errorAccion.set(
        'Demasiados intentos en poco tiempo. Espera un momento antes de volver a intentarlo.',
      );
      return;
    }

    this.errorAccion.set(mensajeDeError(error, fallback));
  }
}
