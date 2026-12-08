import type { AbstractControl, ValidationErrors } from '@angular/forms';

/** Reglas de cuentas de usuario, alineadas con bibliotk-backend#47. */
export const PASSWORD_MAX_LENGTH = 72;
export const LIMITE_LIBROS = { min: 0, max: 10 } as const;
export const DIAS_PRESTAMO = { min: 1, max: 30 } as const;

/** Misma expresión que `STRONG_PASSWORD_REGEX` del backend. */
export const CONTRASENA_ROBUSTA = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,72}$/;

export interface RequisitoContrasena {
  id: string;
  texto: string;
  cumple: (valor: string) => boolean;
}

export const REQUISITOS_CONTRASENA: readonly RequisitoContrasena[] = [
  {
    id: 'longitud',
    texto: 'Entre 8 y 72 caracteres',
    cumple: (v) => v.length >= 8 && v.length <= PASSWORD_MAX_LENGTH,
  },
  { id: 'mayuscula', texto: 'Una letra mayúscula', cumple: (v) => /[A-Z]/.test(v) },
  { id: 'minuscula', texto: 'Una letra minúscula', cumple: (v) => /[a-z]/.test(v) },
  { id: 'numero', texto: 'Un número', cumple: (v) => /\d/.test(v) },
  {
    id: 'especial',
    texto: 'Un carácter especial (por ejemplo ! # $ %)',
    cumple: (v) => /[^A-Za-z0-9\s]/.test(v),
  },
];

/**
 * Exige la política de contraseña robusta. Un valor vacío pasa: combínalo con
 * `Validators.required` cuando la contraseña sea obligatoria.
 */
export function contrasenaRobusta(
  control: AbstractControl<string | null>,
): ValidationErrors | null {
  const valor = control.value ?? '';
  if (valor.length === 0) {
    return null;
  }
  return CONTRASENA_ROBUSTA.test(valor) ? null : { contrasenaDebil: true };
}

/** Fecha de hoy en la zona horaria local, con el formato `yyyy-mm-dd` de los `input[type=date]`. */
export function hoyLocal(ahora: Date = new Date()): string {
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

/** Rechaza fechas `yyyy-mm-dd` anteriores a hoy. Un valor vacío pasa. */
export function fechaNoPasada(control: AbstractControl<string | null>): ValidationErrors | null {
  const valor = control.value?.trim() ?? '';
  if (valor.length === 0) {
    return null;
  }
  return valor < hoyLocal() ? { fechaPasada: true } : null;
}

/**
 * Convierte `yyyy-mm-dd` al último instante de ese día en hora local, en ISO 8601.
 * Así "hoy" sigue siendo una vigencia futura para el servidor a cualquier hora del día.
 */
export function finDelDiaLocalIso(fecha: string): string | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha.trim());
  if (!partes) {
    return null;
  }
  const valor = new Date(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]), 23, 59, 59);
  return Number.isNaN(valor.getTime()) ? null : valor.toISOString();
}
