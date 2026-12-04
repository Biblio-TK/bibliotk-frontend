import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import {
  type ActualizarConfiguracionMultas$Params,
  actualizarConfiguracionMultas,
} from '../../core/api/fn/multas/actualizar-configuracion-multas';
import { listarConfiguracionMultas } from '../../core/api/fn/multas/listar-configuracion-multas';
import type { ParametroConfiguracionDto } from '../../core/api/models/parametro-configuracion-dto';
import { AuthService } from '../../core/auth/auth.service';
import { esCancelacionMfa, mensajeDeError } from '../../core/services/api-error.util';

type ClaveEditable = ActualizarConfiguracionMultas$Params['clave'];

const DECIMALES = new Set(['MONTO_MULTA_DIARIA']);
/** Claves que no admiten 0 (un préstamo de 0 días no tiene sentido). */
const POSITIVOS = new Set(['DIAS_PRESTAMO_DEFAULT']);

/** Parámetros globales de multas y préstamos; editables solo por ADMIN. */
@Component({
  selector: 'app-configuracion-tarifas',
  standalone: true,
  templateUrl: './configuracion-tarifas.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfiguracionTarifasComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly mensajes = inject(MessageService);
  private readonly usuario = inject(AuthService).currentUser;

  protected readonly parametros = signal<ParametroConfiguracionDto[]>([]);
  protected readonly cargando = signal<boolean>(true);
  protected readonly error = signal<string | null>(null);
  protected readonly editando = signal<string | null>(null);
  protected readonly borrador = signal<string>('');
  protected readonly guardando = signal<boolean>(false);

  protected readonly puedeEditar = computed(() => this.usuario()?.rol === 'ADMIN');
  protected readonly borradorValido = computed(() => {
    const clave = this.editando();
    const valor = this.borrador().trim();
    if (!clave || !valor) {
      return false;
    }
    const parametro = this.parametros().find((p) => p.clave === clave);
    if (parametro?.tipoDato !== 'NUMBER') {
      return valor.length <= 255;
    }
    if (DECIMALES.has(clave)) {
      return /^\d+(\.\d{1,2})?$/.test(valor);
    }
    return POSITIVOS.has(clave) ? /^[1-9]\d*$/.test(valor) : /^\d+$/.test(valor);
  });

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      this.parametros.set(await this.api.invoke(listarConfiguracionMultas, {}));
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error, 'No fue posible cargar la configuración.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected editar(parametro: ParametroConfiguracionDto): void {
    this.editando.set(parametro.clave);
    this.borrador.set(parametro.valor);
  }

  protected cancelar(): void {
    this.editando.set(null);
  }

  protected onBorrador(event: Event): void {
    this.borrador.set((event.target as HTMLInputElement).value);
  }

  protected async guardar(): Promise<void> {
    const clave = this.editando();
    if (!clave || !this.borradorValido() || this.guardando()) {
      return;
    }

    this.guardando.set(true);
    try {
      const actualizado = await this.api.invoke(actualizarConfiguracionMultas, {
        clave: clave as ClaveEditable,
        body: { valor: this.borrador().trim() },
      });
      this.parametros.update((lista) =>
        lista.map((parametro) => (parametro.clave === actualizado.clave ? actualizado : parametro)),
      );
      this.editando.set(null);
      this.mensajes.add({
        severity: 'success',
        summary: 'Parámetro actualizado',
        detail: `${actualizado.clave} ahora vale ${actualizado.valor}.`,
      });
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.mensajes.add({
        severity: 'error',
        summary: 'No se pudo guardar',
        detail: mensajeDeError(error, 'Intenta nuevamente.'),
      });
    } finally {
      this.guardando.set(false);
    }
  }
}
