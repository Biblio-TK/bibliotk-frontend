import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { configurarPreguntaSeguridad } from '../../../../core/api/fn/auth/configurar-pregunta-seguridad';
import { obtenerPreguntaSeguridad } from '../../../../core/api/fn/auth/obtener-pregunta-seguridad';
import type { ConfigurarPreguntaSeguridadDto } from '../../../../core/api/models/configurar-pregunta-seguridad-dto';
import type { PreguntaSeguridadEstadoDto } from '../../../../core/api/models/pregunta-seguridad-estado-dto';
import {
  esCancelacionMfa,
  estadoHttpDeError,
  mensajeDeError,
} from '../../../../core/services/api-error.util';

export const PREGUNTA_RESPUESTA_MIN_LENGTH = 2;
export const PREGUNTA_RESPUESTA_MAX_LENGTH = 100;
const PASSWORD_ACTUAL_MAX_LENGTH = 128;

function longitudRespuestaRecortada(control: AbstractControl): ValidationErrors | null {
  const valor = typeof control.value === 'string' ? control.value.trim() : '';
  if (!valor) {
    return { required: true };
  }
  if (valor.length < PREGUNTA_RESPUESTA_MIN_LENGTH) {
    return {
      minlength: { requiredLength: PREGUNTA_RESPUESTA_MIN_LENGTH, actualLength: valor.length },
    };
  }
  if (valor.length > PREGUNTA_RESPUESTA_MAX_LENGTH) {
    return {
      maxlength: { requiredLength: PREGUNTA_RESPUESTA_MAX_LENGTH, actualLength: valor.length },
    };
  }
  return null;
}

function respuestasCoinciden(group: AbstractControl): ValidationErrors | null {
  const respuesta = String(group.get('respuesta')?.value ?? '').trim();
  const confirmar = String(group.get('confirmarRespuesta')?.value ?? '').trim();
  if (!respuesta || !confirmar) {
    return null;
  }
  return respuesta === confirmar ? null : { respuestasNoCoinciden: true };
}

@Component({
  selector: 'app-pregunta-seguridad-card',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './pregunta-seguridad-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreguntaSeguridadCardComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly mensajes = inject(MessageService, { optional: true });

  protected readonly estado = signal<PreguntaSeguridadEstadoDto | null>(null);
  protected readonly cargando = signal<boolean>(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly editando = signal<boolean>(false);
  protected readonly guardando = signal<boolean>(false);
  protected readonly intentoGuardar = signal<boolean>(false);
  protected readonly errorAccion = signal<string | null>(null);
  protected readonly exitoMensaje = signal<string | null>(null);
  protected readonly mostrarRespuesta = signal<boolean>(false);
  protected readonly mostrarPasswordActual = signal<boolean>(false);

  protected readonly minRespuesta = PREGUNTA_RESPUESTA_MIN_LENGTH;
  protected readonly maxRespuesta = PREGUNTA_RESPUESTA_MAX_LENGTH;

  protected readonly form = new FormGroup(
    {
      pregunta: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      respuesta: new FormControl('', {
        nonNullable: true,
        validators: [longitudRespuestaRecortada],
      }),
      confirmarRespuesta: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      passwordActual: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(PASSWORD_ACTUAL_MAX_LENGTH)],
      }),
    },
    { validators: respuestasCoinciden },
  );

  ngOnInit(): void {
    void this.cargarEstado();
  }

  protected async cargarEstado(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);

    try {
      const respuesta = await this.api.invoke(obtenerPreguntaSeguridad);
      if (respuesta && Array.isArray(respuesta.catalogo)) {
        this.estado.set(respuesta);
        if (!respuesta.configurada) {
          this.prepararFormulario(respuesta.catalogo[0] ?? '');
          this.editando.set(true);
        }
      } else {
        this.estado.set(null);
      }
    } catch (error: unknown) {
      this.estado.set(null);
      this.errorCarga.set(
        mensajeDeError(error, 'No fue posible consultar el estado de tu pregunta secreta.'),
      );
    } finally {
      this.cargando.set(false);
    }
  }

  protected abrirEdicion(): void {
    const actual = this.estado();
    if (!actual) {
      return;
    }
    this.exitoMensaje.set(null);
    this.errorAccion.set(null);
    this.prepararFormulario(actual.pregunta ?? actual.catalogo[0] ?? '');
    this.editando.set(true);
  }

  protected cancelarEdicion(): void {
    if (this.guardando()) {
      return;
    }
    this.editando.set(false);
    this.errorAccion.set(null);
    this.intentoGuardar.set(false);
    this.mostrarRespuesta.set(false);
    this.mostrarPasswordActual.set(false);
    this.form.reset({
      pregunta: this.estado()?.pregunta ?? '',
      respuesta: '',
      confirmarRespuesta: '',
      passwordActual: '',
    });
  }

  protected async guardar(): Promise<void> {
    this.intentoGuardar.set(true);
    this.errorAccion.set(null);
    this.exitoMensaje.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.guardando()) {
      return;
    }

    const { pregunta, respuesta, passwordActual } = this.form.getRawValue();
    const preguntaLimpia = pregunta.trim();
    const catalogo = this.estado()?.catalogo ?? [];
    if (!catalogo.includes(preguntaLimpia)) {
      this.errorAccion.set('Selecciona una pregunta válida del catálogo.');
      return;
    }

    this.guardando.set(true);

    try {
      const actualizado = await this.api.invoke(configurarPreguntaSeguridad, {
        body: {
          pregunta: preguntaLimpia as ConfigurarPreguntaSeguridadDto['pregunta'],
          respuesta: respuesta.trim(),
          passwordActual,
        },
      });
      this.estado.set(actualizado);
      this.editando.set(false);
      this.intentoGuardar.set(false);
      this.mostrarRespuesta.set(false);
      this.mostrarPasswordActual.set(false);
      this.form.reset({
        pregunta: actualizado.pregunta ?? '',
        respuesta: '',
        confirmarRespuesta: '',
        passwordActual: '',
      });
      this.exitoMensaje.set('Tu pregunta secreta se guardó correctamente.');
      this.mensajes?.add({
        severity: 'success',
        summary: 'Pregunta secreta guardada',
        detail: 'Ya puedes usarla para recuperar tu contraseña si pierdes el acceso.',
      });
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }

      const detalle =
        estadoHttpDeError(error) === 429
          ? 'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo.'
          : mensajeDeError(error, 'No fue posible guardar tu pregunta secreta.');

      this.errorAccion.set(detalle);
      this.mensajes?.add({
        severity: 'error',
        summary: 'Error al guardar pregunta',
        detail: detalle,
      });
    } finally {
      this.guardando.set(false);
    }
  }

  private prepararFormulario(preguntaInicial: string): void {
    this.intentoGuardar.set(false);
    this.mostrarRespuesta.set(false);
    this.mostrarPasswordActual.set(false);
    this.form.reset({
      pregunta: preguntaInicial,
      respuesta: '',
      confirmarRespuesta: '',
      passwordActual: '',
    });
  }
}
