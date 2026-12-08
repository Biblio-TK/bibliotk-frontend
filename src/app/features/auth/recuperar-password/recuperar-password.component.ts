import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Ripple } from 'primeng/ripple';
import { Api } from '../../../core/api/api';
import { obtenerPreguntaRecuperacion } from '../../../core/api/fn/auth/obtener-pregunta-recuperacion';
import { solicitarRecuperacionPassword } from '../../../core/api/fn/auth/solicitar-recuperacion-password';
import { verificarPreguntaRecuperacion } from '../../../core/api/fn/auth/verificar-pregunta-recuperacion';
import type { VerificarPreguntaRecuperacionDto } from '../../../core/api/models/verificar-pregunta-recuperacion-dto';
import {
  codigoDeError,
  estadoHttpDeError,
  mensajeDeError,
} from '../../../core/services/api-error.util';
import { ThemeService } from '../../../core/theme/theme.service';

export const MENSAJE_GENERICO_RECUPERACION =
  'Si el correo está registrado, recibirás un enlace en unos minutos.';
export const MAX_INTENTOS_PREGUNTA = 5;

export type MetodoRecuperacion = 'CORREO' | 'PREGUNTA';
export type PasoPreguntaRecuperacion = 'IDENTIFICADOR' | 'RESPUESTA';

/**
 * Pantalla pública para recuperar la contraseña por correo electrónico o mediante pregunta secreta.
 */
@Component({
  selector: 'app-recuperar-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, Ripple],
  templateUrl: './recuperar-password.component.html',
  styleUrl: './recuperar-password.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecuperarPasswordComponent {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly themeService = inject(ThemeService);

  protected readonly metodo = signal<MetodoRecuperacion>('CORREO');

  // Estado del método por correo
  protected readonly enviando = signal<boolean>(false);
  protected readonly enviado = signal<boolean>(false);
  protected readonly mensajeConfirmacion = signal<string | null>(null);
  protected readonly errorMensaje = signal<string | null>(null);
  protected readonly intentoEnvio = signal<boolean>(false);

  // Estado del método por pregunta secreta
  protected readonly pasoPregunta = signal<PasoPreguntaRecuperacion>('IDENTIFICADOR');
  protected readonly identificadorConfirmado = signal<string>('');
  protected readonly preguntaMostrada = signal<string | null>(null);
  protected readonly consultandoPregunta = signal<boolean>(false);
  protected readonly verificandoRespuesta = signal<boolean>(false);
  protected readonly intentoPaso1 = signal<boolean>(false);
  protected readonly intentoPaso2 = signal<boolean>(false);
  protected readonly mostrarRespuesta = signal<boolean>(false);
  protected readonly requiereMfa = signal<boolean>(false);
  protected readonly usarCodigoRespaldo = signal<boolean>(false);
  protected readonly intentosFallidosPregunta = signal<number>(0);
  protected readonly bloqueadoTemporalmente = signal<boolean>(false);
  protected readonly avisoBloqueo = signal<string | null>(null);

  protected readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(150)],
    }),
  });

  protected readonly identificadorForm = new FormGroup({
    identifier: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(150)],
    }),
  });

  protected readonly respuestaForm = new FormGroup({
    respuesta: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    codigo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^\d{6}$/)],
    }),
    codigoRespaldo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(20)],
    }),
  });

  protected seleccionarMetodo(nuevo: MetodoRecuperacion): void {
    if (this.metodo() === nuevo) {
      return;
    }
    this.metodo.set(nuevo);
    this.errorMensaje.set(null);
  }

  protected async onSubmit(): Promise<void> {
    this.intentoEnvio.set(true);
    this.errorMensaje.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.enviando()) {
      return;
    }

    const email = this.form.controls.email.value.trim();
    this.enviando.set(true);

    try {
      await this.api.invoke(solicitarRecuperacionPassword, { body: { email } });
      this.enviado.set(true);
      this.mensajeConfirmacion.set(MENSAJE_GENERICO_RECUPERACION);
    } catch (err: unknown) {
      if (estadoHttpDeError(err) === 429) {
        this.errorMensaje.set(
          'Has realizado demasiadas solicitudes en poco tiempo. Espera unos minutos antes de volver a intentarlo.',
        );
      } else {
        this.errorMensaje.set(
          mensajeDeError(
            err,
            'No fue posible procesar tu solicitud. Intenta nuevamente más tarde.',
          ),
        );
      }
    } finally {
      this.enviando.set(false);
    }
  }

  protected reiniciarFormulario(): void {
    this.enviado.set(false);
    this.mensajeConfirmacion.set(null);
    this.errorMensaje.set(null);
    this.intentoEnvio.set(false);
    this.form.reset({ email: '' });
  }

  protected async onSubmitIdentificador(): Promise<void> {
    this.intentoPaso1.set(true);
    this.errorMensaje.set(null);
    this.avisoBloqueo.set(null);

    const identifier = this.identificadorForm.controls.identifier.value.trim();
    if (!identifier || this.identificadorForm.invalid) {
      this.identificadorForm.markAllAsTouched();
      return;
    }
    if (this.consultandoPregunta()) {
      return;
    }

    this.consultandoPregunta.set(true);

    try {
      const resp = await this.api.invoke(obtenerPreguntaRecuperacion, { body: { identifier } });
      this.identificadorConfirmado.set(identifier);
      this.preguntaMostrada.set(resp.pregunta);
      this.pasoPregunta.set('RESPUESTA');
      this.intentoPaso2.set(false);
      this.requiereMfa.set(false);
      this.usarCodigoRespaldo.set(false);
      this.mostrarRespuesta.set(false);
      this.intentosFallidosPregunta.set(0);
      this.bloqueadoTemporalmente.set(false);
      this.avisoBloqueo.set(null);
      this.respuestaForm.reset({ respuesta: '', codigo: '', codigoRespaldo: '' });
    } catch (err: unknown) {
      const status = estadoHttpDeError(err);
      if (status === 429 || status === 423) {
        this.avisoBloqueo.set(
          status === 429
            ? 'Has realizado demasiadas consultas en poco tiempo. Espera unos minutos o recupera tu contraseña por correo.'
            : mensajeDeError(
                err,
                'Este método está bloqueado temporalmente. Intenta más tarde o recupera tu contraseña por correo.',
              ),
        );
      } else {
        this.errorMensaje.set(
          mensajeDeError(
            err,
            'No fue posible consultar tu pregunta secreta. Intenta nuevamente más tarde.',
          ),
        );
      }
    } finally {
      this.consultandoPregunta.set(false);
    }
  }

  protected volverAIdentificador(): void {
    this.pasoPregunta.set('IDENTIFICADOR');
    this.preguntaMostrada.set(null);
    this.intentoPaso1.set(false);
    this.intentoPaso2.set(false);
    this.requiereMfa.set(false);
    this.usarCodigoRespaldo.set(false);
    this.mostrarRespuesta.set(false);
    this.intentosFallidosPregunta.set(0);
    this.bloqueadoTemporalmente.set(false);
    this.avisoBloqueo.set(null);
    this.errorMensaje.set(null);
    this.respuestaForm.reset({ respuesta: '', codigo: '', codigoRespaldo: '' });
  }

  protected alternarMetodoMfa(): void {
    this.usarCodigoRespaldo.update((val) => !val);
    this.respuestaForm.controls.codigo.reset('');
    this.respuestaForm.controls.codigoRespaldo.reset('');
    this.errorMensaje.set(null);
  }

  protected async onSubmitRespuesta(): Promise<void> {
    this.intentoPaso2.set(true);
    this.errorMensaje.set(null);

    if (this.bloqueadoTemporalmente() || this.verificandoRespuesta()) {
      return;
    }

    const respuesta = this.respuestaForm.controls.respuesta.value.trim();
    if (!respuesta) {
      this.respuestaForm.controls.respuesta.markAsTouched();
      return;
    }

    const codigo = this.respuestaForm.controls.codigo.value.trim();
    const codigoRespaldo = this.respuestaForm.controls.codigoRespaldo.value.trim();

    if (this.requiereMfa()) {
      if (this.usarCodigoRespaldo()) {
        if (!codigoRespaldo || codigoRespaldo.length > 20) {
          this.respuestaForm.controls.codigoRespaldo.markAsTouched();
          this.errorMensaje.set('Ingresa un código de respaldo válido.');
          return;
        }
      } else if (!/^\d{6}$/.test(codigo)) {
        this.respuestaForm.controls.codigo.markAsTouched();
        this.errorMensaje.set('Ingresa el código TOTP de 6 dígitos.');
        return;
      }
    }

    const body: VerificarPreguntaRecuperacionDto = {
      identifier: this.identificadorConfirmado(),
      respuesta,
      ...(this.requiereMfa() ? (this.usarCodigoRespaldo() ? { codigoRespaldo } : { codigo }) : {}),
    };

    this.verificandoRespuesta.set(true);

    try {
      const resultado = await this.api.invoke(verificarPreguntaRecuperacion, { body });
      if (!resultado?.token) {
        this.errorMensaje.set('No se recibió el token de recuperación. Intenta nuevamente.');
        return;
      }
      await this.router.navigate(['/restablecer-password'], {
        queryParams: { token: resultado.token },
      });
    } catch (err: unknown) {
      this.manejarErrorVerificacion(err);
    } finally {
      this.verificandoRespuesta.set(false);
    }
  }

  private manejarErrorVerificacion(err: unknown): void {
    const status = estadoHttpDeError(err);
    const code = codigoDeError(err);

    if (status === 403 && code === 'MFA_REQUIRED') {
      this.requiereMfa.set(true);
      this.intentoPaso2.set(false);
      this.errorMensaje.set(
        mensajeDeError(
          err,
          'Tu cuenta tiene verificación en dos pasos: ingresa el código de tu app autenticadora o un código de respaldo.',
        ),
      );
      return;
    }

    if (code === 'MFA_LOCKED' || status === 423) {
      this.bloqueadoTemporalmente.set(true);
      this.avisoBloqueo.set(
        mensajeDeError(
          err,
          'Se superó el límite de intentos. La recuperación por pregunta secreta quedó bloqueada temporalmente. Intenta más tarde o usa recuperación por correo.',
        ),
      );
      this.errorMensaje.set(null);
      return;
    }

    if (status === 429) {
      this.bloqueadoTemporalmente.set(true);
      this.avisoBloqueo.set(
        'Has realizado demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo o recupera tu contraseña por correo.',
      );
      this.errorMensaje.set(null);
      return;
    }

    const intentos = this.intentosFallidosPregunta() + 1;
    this.intentosFallidosPregunta.set(intentos);

    if (intentos >= MAX_INTENTOS_PREGUNTA) {
      this.bloqueadoTemporalmente.set(true);
      this.avisoBloqueo.set(
        'Se alcanzó el límite de 5 respuestas incorrectas. Este método quedó bloqueado temporalmente por 30 minutos; puedes recuperar tu contraseña por correo.',
      );
      this.errorMensaje.set(null);
      return;
    }

    this.errorMensaje.set(
      mensajeDeError(err, 'Respuesta incorrecta. Verifica tus datos e inténtalo nuevamente.'),
    );
  }
}
