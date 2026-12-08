import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Ripple } from 'primeng/ripple';
import { Api } from '../../../core/api/api';
import { solicitarRecuperacionPassword } from '../../../core/api/fn/auth/solicitar-recuperacion-password';
import { estadoHttpDeError, mensajeDeError } from '../../../core/services/api-error.util';
import { ThemeService } from '../../../core/theme/theme.service';

export const MENSAJE_GENERICO_RECUPERACION =
  'Si el correo está registrado, recibirás un enlace en unos minutos.';

/**
 * Pantalla pública para solicitar un enlace de recuperación de contraseña por correo electrónico.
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
  protected readonly themeService = inject(ThemeService);

  protected readonly enviando = signal<boolean>(false);
  protected readonly enviado = signal<boolean>(false);
  protected readonly mensajeConfirmacion = signal<string | null>(null);
  protected readonly errorMensaje = signal<string | null>(null);
  protected readonly intentoEnvio = signal<boolean>(false);

  protected readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(150)],
    }),
  });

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
}
