import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  type AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type ValidationErrors,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Api } from '../../../core/api/api';
import { crearSolicitudUsuario } from '../../../core/api/fn/usuarios/crear-solicitud-usuario';
import { subirFotografiaSolicitud } from '../../../core/api/fn/usuarios/subir-fotografia-solicitud';
import type { CrearSolicitudUsuarioDto } from '../../../core/api/models/crear-solicitud-usuario-dto';
import { mensajeDeError } from '../../../core/services/api-error.util';
import {
  AvisoLegalComponent,
  type PestanaLegal,
} from '../../../shared/components/aviso-legal/aviso-legal.component';
import { CapturaFotoComponent } from '../../../shared/components/captura-foto/captura-foto.component';
import { RecaptchaComponent } from '../../../shared/components/recaptcha/recaptcha.component';
import { RequisitosContrasenaComponent } from '../../../shared/components/requisitos-contrasena/requisitos-contrasena.component';
import {
  PASSWORD_MAX_LENGTH,
  contrasenaRobusta,
} from '../../../shared/validators/usuario.validators';
import { resolverUrlArchivo } from '../../../shared/utils/archivo-url';

const texto = (max: number, requerido = false): FormControl<string> =>
  new FormControl('', {
    nonNullable: true,
    validators: requerido
      ? [Validators.required, Validators.maxLength(max), sinSoloEspacios]
      : [Validators.maxLength(max)],
  });

function sinSoloEspacios(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim().length === 0 ? { required: true } : null;
}

function contrasenasIguales(grupo: AbstractControl): ValidationErrors | null {
  const password = grupo.get('password')?.value as string;
  const confirmacion = grupo.get('confirmacion')?.value as string;
  return password && confirmacion && password !== confirmacion ? { distintas: true } : null;
}

/** Solicitud pública de cuenta (RF-01): la cuenta queda PENDIENTE hasta su aprobación. */
@Component({
  selector: 'app-registro',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AvisoLegalComponent,
    RecaptchaComponent,
    RequisitosContrasenaComponent,
    CapturaFotoComponent,
  ],
  templateUrl: './registro.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistroComponent {
  private readonly api = inject(Api);
  private readonly captcha = viewChild(RecaptchaComponent);

  /** Token de Google reCAPTCHA; sin él no se puede enviar la solicitud. */
  protected readonly tokenCaptcha = signal<string | null>(null);
  protected readonly mostrarAviso = signal<boolean>(false);
  protected readonly pestanaAviso = signal<PestanaLegal>('PRIVACIDAD');

  protected readonly formulario = new FormGroup(
    {
      nombre: texto(100, true),
      apellidos: texto(100, true),
      matricula: texto(50, true),
      email: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.email, Validators.maxLength(150)],
      }),
      password: new FormControl('', {
        nonNullable: true,
        validators: [
          Validators.required,
          contrasenaRobusta,
          Validators.maxLength(PASSWORD_MAX_LENGTH),
        ],
      }),
      confirmacion: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      carrera: texto(120),
      telefono: texto(20),
      foto: texto(2048),
      aceptaTerminos: new FormControl(false, {
        nonNullable: true,
        validators: [Validators.requiredTrue],
      }),
    },
    { validators: contrasenasIguales },
  );

  protected readonly enviando = signal<boolean>(false);
  protected readonly error = signal<string | null>(null);
  protected readonly enviada = signal<boolean>(false);
  protected readonly intentoEnviar = signal<boolean>(false);
  protected readonly mostrarPassword = signal<boolean>(false);
  protected readonly fotoValor = signal<string>('');
  protected readonly fotoFallida = signal<boolean>(false);
  protected readonly vistaFoto = computed(() => {
    const url = this.fotoValor().trim();
    const valida = /^https?:\/\//i.test(url) || url.startsWith('/uploads/');
    return valida && !this.fotoFallida() ? resolverUrlArchivo(url) : null;
  });
  protected readonly camaraAbierta = signal<boolean>(false);
  protected readonly subiendoFoto = signal<boolean>(false);
  protected readonly errorFoto = signal<string | null>(null);

  constructor() {
    this.formulario.controls.foto.valueChanges.pipe(takeUntilDestroyed()).subscribe((valor) => {
      this.fotoFallida.set(false);
      this.fotoValor.set(valor);
    });
  }

  protected invalido(campo: keyof typeof this.formulario.controls): boolean {
    const control = this.formulario.controls[campo];
    return control.invalid && (control.touched || this.intentoEnviar());
  }

  protected contrasenasDistintas(): boolean {
    return (
      Boolean(this.formulario.errors?.['distintas']) &&
      (this.formulario.controls.confirmacion.touched || this.intentoEnviar())
    );
  }

  protected abrirCamara(): void {
    this.errorFoto.set(null);
    this.camaraAbierta.set(true);
  }

  /** Sube la captura a `POST /usuarios/solicitud/foto` y usa la URL devuelta en la solicitud. */
  protected async subirFotoCapturada(foto: File): Promise<void> {
    this.camaraAbierta.set(false);
    this.subiendoFoto.set(true);
    this.errorFoto.set(null);
    try {
      const { url } = await this.api.invoke(subirFotografiaSolicitud, { body: { foto } });
      this.formulario.controls.foto.setValue(url);
      this.formulario.controls.foto.markAsDirty();
    } catch (error: unknown) {
      this.errorFoto.set(
        mensajeDeError(error, 'No fue posible subir tu fotografía. Intenta nuevamente.'),
      );
    } finally {
      this.subiendoFoto.set(false);
    }
  }

  protected abrirAviso(pestana: PestanaLegal): void {
    this.pestanaAviso.set(pestana);
    this.mostrarAviso.set(true);
  }

  protected async enviar(): Promise<void> {
    this.intentoEnviar.set(true);
    this.formulario.markAllAsTouched();
    const recaptchaToken = this.tokenCaptcha();
    if (this.formulario.invalid || this.enviando() || this.subiendoFoto() || !recaptchaToken) {
      return;
    }

    const valores = this.formulario.getRawValue();
    const opcional = (valor: string): string | undefined => valor.trim() || undefined;
    const carrera = opcional(valores.carrera);
    const telefono = opcional(valores.telefono);
    const foto = opcional(valores.foto);
    const body: CrearSolicitudUsuarioDto = {
      nombre: valores.nombre.trim(),
      apellidos: valores.apellidos.trim(),
      matriculaOIdentificador: valores.matricula.trim(),
      email: valores.email.trim(),
      password: valores.password,
      aceptaTerminos: valores.aceptaTerminos,
      recaptchaToken,
      ...(carrera ? { carreraOArea: carrera } : {}),
      ...(telefono ? { telefono } : {}),
      ...(foto ? { fotografiaUrl: foto } : {}),
    };

    this.enviando.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(crearSolicitudUsuario, { body });
      this.captcha()?.reiniciar();
      this.enviada.set(true);
    } catch (error: unknown) {
      this.error.set(
        mensajeDeError(error, 'No fue posible enviar tu solicitud. Intenta nuevamente.'),
      );
      // Google acepta cada token una sola vez: tras un fallo hay que volver a marcar la casilla.
      this.captcha()?.reiniciar();
    } finally {
      this.enviando.set(false);
    }
  }
}
