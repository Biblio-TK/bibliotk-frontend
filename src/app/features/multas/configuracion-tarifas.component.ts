import { NgClass } from '@angular/common';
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

interface MetaParametro {
  titulo: string;
  icono: string;
  prefijo?: string;
  unidad: string;
  ayuda: string;
  clasesIcono: string;
}

export interface LimiteParametroConfiguracion {
  min: number;
  max: number | null;
  entero: boolean;
  maxDecimales: number;
}

/**
 * Topes operativos alineados con `Biblio-TK/bibliotk-backend#79` (`BE-05`).
 */
export const LIMITES_CONFIGURACION: Readonly<Record<string, LimiteParametroConfiguracion>> = {
  DIAS_PRESTAMO_DEFAULT: {
    min: 1,
    max: 31,
    entero: true,
    maxDecimales: 0,
  },
  MONTO_MULTA_DIARIA: {
    min: 0,
    max: 100,
    entero: false,
    maxDecimales: 2,
  },
  MAX_LIBROS_DEFAULT: {
    min: 0,
    max: null,
    entero: true,
    maxDecimales: 0,
  },
  LIMITE_LIBROS_DEFAULT: {
    min: 0,
    max: null,
    entero: true,
    maxDecimales: 0,
  },
  MAX_RENOVACIONES: {
    min: 0,
    max: null,
    entero: true,
    maxDecimales: 0,
  },
};

const META_LIBROS_SIMULTANEOS: MetaParametro = {
  titulo: 'Límite de libros simultáneos',
  icono: 'pi pi-book',
  unidad: 'libros',
  ayuda: 'Número entero mayor o igual a 0 (ej. 3).',
  clasesIcono: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300',
};

const META_PARAMETROS: Record<string, MetaParametro> = {
  MONTO_MULTA_DIARIA: {
    titulo: 'Tarifa de multa diaria',
    icono: 'pi pi-dollar',
    prefijo: '$',
    unidad: 'MXN / día',
    ayuda: 'Monto entre $0.00 y $100.00 MXN con hasta 2 decimales (ej. 15.00).',
    clasesIcono: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300',
  },
  DIAS_PRESTAMO_DEFAULT: {
    titulo: 'Plazo estándar de préstamo',
    icono: 'pi pi-calendar',
    unidad: 'días',
    ayuda: 'Número entero entre 1 y 31 días (ej. 14).',
    clasesIcono: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  MAX_LIBROS_DEFAULT: META_LIBROS_SIMULTANEOS,
  LIMITE_LIBROS_DEFAULT: META_LIBROS_SIMULTANEOS,
  MAX_RENOVACIONES: {
    titulo: 'Renovaciones permitidas',
    icono: 'pi pi-refresh',
    unidad: 'renovaciones',
    ayuda: 'Número entero mayor o igual a 0 (ej. 1).',
    clasesIcono: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

const FORMATO_FECHA = new Intl.DateTimeFormat('es-MX', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/** Parámetros globales de multas y préstamos; editables solo por ADMIN. */
@Component({
  selector: 'app-configuracion-tarifas',
  standalone: true,
  imports: [NgClass],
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
    const limite = LIMITES_CONFIGURACION[clave];
    if (!limite) {
      return /^\d+$/.test(valor);
    }
    const parsed = Number(valor);
    if (limite.entero) {
      return (
        /^\d+$/.test(valor) &&
        Number.isSafeInteger(parsed) &&
        parsed >= limite.min &&
        (limite.max === null || parsed <= limite.max)
      );
    }
    const patronDecimal = new RegExp(`^\\d+(?:\\.\\d{1,${limite.maxDecimales}})?$`);
    return (
      patronDecimal.test(valor) &&
      Number.isFinite(parsed) &&
      parsed >= limite.min &&
      (limite.max === null || parsed <= limite.max)
    );
  });

  protected readonly mensajeErrorBorrador = computed<string | null>(() => {
    const clave = this.editando();
    if (!clave || this.borradorValido()) {
      return null;
    }
    const valor = this.borrador().trim();
    if (!valor) {
      return 'Ingresa un valor antes de guardar.';
    }
    const parametro = this.parametros().find((p) => p.clave === clave);
    if (parametro?.tipoDato !== 'NUMBER') {
      return 'El valor no puede superar 255 caracteres.';
    }
    if (clave === 'DIAS_PRESTAMO_DEFAULT') {
      if (/^\d+$/.test(valor) && Number(valor) > 31) {
        return 'Máximo 31 días.';
      }
      return 'Ingresa un número entero mayor a 0 (entre 1 y 31 días, sin decimales).';
    }
    if (clave === 'MONTO_MULTA_DIARIA') {
      if (/^\d+(?:\.\d{1,2})?$/.test(valor) && Number(valor) > 100) {
        return 'La multa diaria no puede superar $100.00 MXN.';
      }
      return 'Ingresa un monto válido entre $0.00 y $100.00 MXN con hasta 2 decimales (ej. 15.00).';
    }
    return 'Ingresa un número entero mayor o igual a 0 (sin decimales).';
  });

  ngOnInit(): void {
    void this.cargar();
  }

  protected metaDe(parametro: ParametroConfiguracionDto): MetaParametro {
    const conocida = META_PARAMETROS[parametro.clave];
    if (conocida) {
      return conocida;
    }
    const tituloHumano = parametro.clave
      .toLowerCase()
      .split('_')
      .filter(Boolean)
      .map((parte, idx) => (idx === 0 ? parte.charAt(0).toUpperCase() + parte.slice(1) : parte))
      .join(' ');
    return {
      titulo: tituloHumano || parametro.clave,
      icono: 'pi pi-sliders-h',
      unidad: '',
      ayuda: 'Ingresa un valor válido.',
      clasesIcono: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    };
  }

  protected esDecimal(clave: string): boolean {
    return !(LIMITES_CONFIGURACION[clave]?.entero ?? true);
  }

  protected formatearFecha(iso: string): string {
    if (!iso) {
      return '';
    }
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) {
      return '';
    }
    return FORMATO_FECHA.format(fecha);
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
