import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../../core/api/api';
import { crearSolicitudUsuario } from '../../../core/api/fn/usuarios/crear-solicitud-usuario';
import type { CrearSolicitudUsuarioDto } from '../../../core/api/models/crear-solicitud-usuario-dto';
import type { UsuarioPublicoDto } from '../../../core/api/models/usuario-publico-dto';
import { mensajeDeError } from '../../../core/services/api-error.util';
import { AvisoLegalComponent } from '../../../shared/components/aviso-legal/aviso-legal.component';
import { RecaptchaComponent } from '../../../shared/components/recaptcha/recaptcha.component';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_FOTO_URL_LENGTH = 2048; // Límite @MaxLength(2048) en CrearSolicitudUsuarioDto del backend
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value as string | undefined;
  const confirmPassword = control.get('confirmPassword')?.value as string | undefined;
  if (!password || !confirmPassword) return null;
  return password === confirmPassword ? null : { passwordMismatch: true };
}

/**
 * Formulario público de solicitud de inscripción bibliotecaria (RF-01 / Sec. 16.2 y 16.5).
 * Captura datos de identificación, fotografía para la credencial digital QR y consentimiento
 * obligatorio del Aviso de Privacidad y Reglamento Interno antes de invocar `POST /usuarios/solicitud`.
 */
@Component({
  selector: 'app-registro-solicitud',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AvisoLegalComponent, RecaptchaComponent],
  templateUrl: './registro-solicitud.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistroSolicitudComponent {
  private readonly api = inject(Api);
  private readonly captcha = viewChild(RecaptchaComponent);

  /** Token de Google reCAPTCHA; sin él no se puede enviar la solicitud. */
  protected readonly tokenCaptcha = signal<string | null>(null);
  protected readonly intentoEnviar = signal<boolean>(false);

  protected readonly enviando = signal<boolean>(false);
  protected readonly errorMensaje = signal<string | null>(null);
  protected readonly errorFoto = signal<string | null>(null);
  protected readonly fotoPreview = signal<string | null>(null);
  protected readonly fotoNombre = signal<string | null>(null);
  protected readonly mostrarPassword = signal<boolean>(false);
  protected readonly mostrarAvisoModal = signal<boolean>(false);
  protected readonly pestanaLegal = signal<'PRIVACIDAD' | 'REGLAMENTO'>('PRIVACIDAD');
  protected readonly solicitudConfirmada = signal<UsuarioPublicoDto | null>(null);

  protected readonly formulario = new FormGroup(
    {
      matriculaOIdentificador: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(4), Validators.maxLength(50)],
      }),
      nombre: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(2), Validators.maxLength(100)],
      }),
      apellidos: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(2), Validators.maxLength(100)],
      }),
      email: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.email, Validators.maxLength(150)],
      }),
      telefono: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(7), Validators.maxLength(20)],
      }),
      carreraOArea: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(120)],
      }),
      direccion: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(6), Validators.maxLength(200)],
      }),
      password: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(8), Validators.maxLength(72)],
      }),
      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      aceptaPrivacidadYReglamento: new FormControl(false, {
        nonNullable: true,
        validators: [Validators.requiredTrue],
      }),
    },
    { validators: passwordsMatchValidator },
  );

  protected togglePassword(): void {
    this.mostrarPassword.update((v) => !v);
  }

  protected abrirModalLegal(pestana: 'PRIVACIDAD' | 'REGLAMENTO'): void {
    this.pestanaLegal.set(pestana);
    this.mostrarAvisoModal.set(true);
  }

  protected onFotoSeleccionada(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.errorFoto.set(null);

    if (!file) {
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      this.errorFoto.set('Formato no permitido. Selecciona una imagen JPG, PNG o WebP.');
      input.value = '';
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      this.errorFoto.set('La fotografía supera el límite de 2 MB. Elige una imagen más ligera.');
      input.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (dataUrl) {
        this.fotoPreview.set(dataUrl);
        this.fotoNombre.set(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  protected quitarFoto(): void {
    this.fotoPreview.set(null);
    this.fotoNombre.set(null);
    this.errorFoto.set(null);
  }

  protected async onSubmit(): Promise<void> {
    this.intentoEnviar.set(true);
    const recaptchaToken = this.tokenCaptcha();
    if (this.formulario.invalid || !recaptchaToken || this.enviando()) {
      this.formulario.markAllAsTouched();
      return;
    }

    // Se marca antes de procesar la fotografía para bloquear un segundo envío con el mismo token.
    this.enviando.set(true);
    this.errorMensaje.set(null);

    const val = this.formulario.getRawValue();
    const fotoNormalizada = await this.normalizarFotografiaUrl(this.fotoPreview());
    const body: CrearSolicitudUsuarioDto = {
      matriculaOIdentificador: val.matriculaOIdentificador.trim(),
      nombre: val.nombre.trim(),
      apellidos: val.apellidos.trim(),
      email: val.email.trim().toLowerCase(),
      password: val.password,
      telefono: val.telefono.trim() || null,
      carreraOArea: val.carreraOArea.trim() || null,
      fotografiaUrl: fotoNormalizada,
      aceptaTerminos: val.aceptaPrivacidadYReglamento,
      recaptchaToken,
    };

    try {
      const creado = await this.api.invoke(crearSolicitudUsuario, { body });
      this.solicitudConfirmada.set(creado);
      this.captcha()?.reiniciar();
    } catch (err: unknown) {
      // Google acepta cada token una sola vez: tras un fallo hay que volver a marcar la casilla.
      this.captcha()?.reiniciar();
      if (err instanceof HttpErrorResponse) {
        if (err.status === 409) {
          this.errorMensaje.set(
            mensajeDeError(
              err,
              'Ya existe una cuenta o solicitud registrada con esa matrícula o correo electrónico.',
            ),
          );
        } else if (err.status === 400) {
          this.errorMensaje.set(
            mensajeDeError(
              err,
              'Algunos datos del formulario no son válidos. Revisa los campos marcados.',
            ),
          );
        } else {
          this.errorMensaje.set(
            mensajeDeError(err, 'No se pudo enviar tu solicitud. Intenta nuevamente más tarde.'),
          );
        }
      } else {
        this.errorMensaje.set(
          mensajeDeError(err, 'No se pudo enviar tu solicitud. Verifica tu conexión.'),
        );
      }
    } finally {
      this.enviando.set(false);
    }
  }

  /**
   * Ajusta la fotografía al límite `@MaxLength(2048)` de `CrearSolicitudUsuarioDto` en backend,
   * generando una miniatura compacta o enviando `null` si excede la longitud permitida.
   */
  private async normalizarFotografiaUrl(raw: string | null): Promise<string | null> {
    if (!raw) return null;
    if (raw.length <= MAX_FOTO_URL_LENGTH) return raw;
    if (typeof document === 'undefined' || typeof Image === 'undefined') return null;

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 36;
          canvas.height = 36;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, 36, 36);
          const webp = canvas.toDataURL('image/webp', 0.4);
          if (webp.length <= MAX_FOTO_URL_LENGTH) {
            resolve(webp);
            return;
          }
          const jpeg = canvas.toDataURL('image/jpeg', 0.35);
          resolve(jpeg.length <= MAX_FOTO_URL_LENGTH ? jpeg : null);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = raw;
    });
  }
}
