import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Ripple } from 'primeng/ripple';
import { Api } from '../../../core/api/api';
import { restablecerPassword } from '../../../core/api/fn/auth/restablecer-password';
import { estadoHttpDeError, mensajeDeError } from '../../../core/services/api-error.util';
import { ThemeService } from '../../../core/theme/theme.service';
import { RequisitosContrasenaComponent } from '../../../shared/components/requisitos-contrasena/requisitos-contrasena.component';
import {
  PASSWORD_MAX_LENGTH,
  contrasenaRobusta,
} from '../../../shared/validators/usuario.validators';

function contrasenasCoinciden(control: AbstractControl): ValidationErrors | null {
  const nueva = control.get('nuevaPassword')?.value as string | undefined;
  const confirmar = control.get('confirmarPassword')?.value as string | undefined;
  if (!nueva || !confirmar) {
    return null;
  }
  return nueva === confirmar ? null : { contrasenasNoCoinciden: true };
}

/**
 * Pantalla pública para definir una nueva contraseña usando el token de recuperación de un solo uso.
 */
@Component({
  selector: 'app-restablecer-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, Ripple, RequisitosContrasenaComponent],
  templateUrl: './restablecer-password.component.html',
  styleUrl: './restablecer-password.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestablecerPasswordComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly themeService = inject(ThemeService);

  protected readonly token = signal<string>('');
  protected readonly tokenInvalido = signal<boolean>(false);
  protected readonly showPassword = signal<boolean>(false);
  protected readonly showConfirmPassword = signal<boolean>(false);
  protected readonly enviando = signal<boolean>(false);
  protected readonly intentoEnvio = signal<boolean>(false);
  protected readonly errorMensaje = signal<string | null>(null);
  protected readonly passwordMaxLength = PASSWORD_MAX_LENGTH;

  protected readonly form = new FormGroup(
    {
      nuevaPassword: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          contrasenaRobusta,
          Validators.maxLength(PASSWORD_MAX_LENGTH),
        ],
      }),
      confirmarPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
    },
    { validators: contrasenasCoinciden },
  );

  protected readonly passwordValor = toSignal(this.form.controls.nuevaPassword.valueChanges, {
    initialValue: '',
  });

  ngOnInit(): void {
    const tokenUrl = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    if (!tokenUrl) {
      this.tokenInvalido.set(true);
      this.errorMensaje.set(
        'El enlace de recuperación está incompleto o no contiene un token válido. Solicita uno nuevo.',
      );
      return;
    }
    this.token.set(tokenUrl);
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((visible) => !visible);
  }

  protected toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update((visible) => !visible);
  }

  protected async onSubmit(): Promise<void> {
    this.intentoEnvio.set(true);
    this.errorMensaje.set(null);

    if (this.tokenInvalido() || !this.token()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.enviando()) {
      return;
    }

    const nuevaPassword = this.form.controls.nuevaPassword.value;
    this.enviando.set(true);

    try {
      await this.api.invoke(restablecerPassword, {
        body: {
          token: this.token(),
          nuevaPassword,
        },
      });
      await this.router.navigate(['/login'], {
        queryParams: { passwordRestablecida: '1' },
        replaceUrl: true,
      });
    } catch (err: unknown) {
      const status = estadoHttpDeError(err);
      if (status === 429) {
        this.errorMensaje.set(
          'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo.',
        );
        return;
      }

      if (status === 400) {
        const mensaje = mensajeDeError(
          err,
          'El enlace de recuperación es inválido o ha expirado. Solicita uno nuevo.',
        );
        if (
          /token|enlace|expirad|inv[aá]lid|usad/i.test(mensaje) &&
          !/contrase[ñn]a/i.test(mensaje)
        ) {
          this.tokenInvalido.set(true);
        }
        this.errorMensaje.set(mensaje);
        return;
      }

      this.errorMensaje.set(
        mensajeDeError(err, 'No fue posible restablecer tu contraseña. Intenta nuevamente.'),
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
