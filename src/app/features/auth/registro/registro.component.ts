import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
import type { CrearSolicitudUsuarioDto } from '../../../core/api/models/crear-solicitud-usuario-dto';
import { mensajeDeError } from '../../../core/services/api-error.util';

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
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './registro.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistroComponent {
  private readonly api = inject(Api);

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
        validators: [Validators.required, Validators.minLength(8), Validators.maxLength(72)],
      }),
      confirmacion: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      carrera: texto(120),
      telefono: texto(20),
      foto: texto(2048),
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
    return /^https?:\/\//i.test(url) && !this.fotoFallida() ? url : null;
  });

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

  protected async enviar(): Promise<void> {
    this.intentoEnviar.set(true);
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid || this.enviando()) {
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
      ...(carrera ? { carreraOArea: carrera } : {}),
      ...(telefono ? { telefono } : {}),
      ...(foto ? { fotografiaUrl: foto } : {}),
    };

    this.enviando.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(crearSolicitudUsuario, { body });
      this.enviada.set(true);
    } catch (error: unknown) {
      this.error.set(
        mensajeDeError(error, 'No fue posible enviar tu solicitud. Intenta nuevamente.'),
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
