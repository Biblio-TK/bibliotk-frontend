import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';

const FECHA_PURA_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MEDIANOCHE_UTC_REGEX = /T00:00:00(?:\.0+)?Z$/i;

/** Contexto opcional evaluado en cliente para determinar si un préstamo puede renovarse. */
export interface ContextoRenovacionPrestamo {
  /** Adeudos totales pendientes del lector (si aplica desde el panel o mostrador). */
  tieneAdeudos?: boolean;
}

/**
 * Formatea una fecha ISO 8601 (o `YYYY-MM-DD`) como `DD/MM/AAAA`.
 * Evita corrimientos hacia atrás en zonas horarias negativas cuando llega fecha pura o medianoche UTC.
 */
export function formatearFechaHabilitacion(fechaIso: string | null | undefined): string | null {
  if (!fechaIso) {
    return null;
  }

  const texto = fechaIso.trim();
  if (!texto) {
    return null;
  }

  const coincidenciaFechaPura = FECHA_PURA_REGEX.exec(texto);
  if (coincidenciaFechaPura) {
    const anio = Number(coincidenciaFechaPura[1]);
    const mes = Number(coincidenciaFechaPura[2]);
    const dia = Number(coincidenciaFechaPura[3]);
    const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));
    if (
      fechaUtc.getUTCFullYear() !== anio ||
      fechaUtc.getUTCMonth() !== mes - 1 ||
      fechaUtc.getUTCDate() !== dia
    ) {
      return null;
    }
    return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${anio}`;
  }

  const fecha = new Date(texto);
  if (Number.isNaN(fecha.getTime())) {
    return null;
  }

  const usarUtc = MEDIANOCHE_UTC_REGEX.test(texto);
  const dia = String(usarUtc ? fecha.getUTCDate() : fecha.getDate()).padStart(2, '0');
  const mes = String((usarUtc ? fecha.getUTCMonth() : fecha.getMonth()) + 1).padStart(2, '0');
  const anio = usarUtc ? fecha.getUTCFullYear() : fecha.getFullYear();
  return `${dia}/${mes}/${anio}`;
}

/**
 * Determina el motivo por el cual un préstamo no es elegible para renovación o `null` si puede renovarse.
 */
export function obtenerMotivoNoRenovable(
  prestamo: PrestamoDetalladoDto,
  contexto: ContextoRenovacionPrestamo = {},
): string | null {
  if (prestamo.estatusVigencia === 'VENCIDO' || prestamo.estado === 'VENCIDO') {
    return 'Préstamo vencido: devuélvelo en mostrador.';
  }
  if (prestamo.estado === 'DEVUELTO' || prestamo.estatusVigencia === 'DEVUELTO') {
    return 'El préstamo ya fue devuelto.';
  }
  if (contexto.tieneAdeudos) {
    return 'Tienes adeudos pendientes.';
  }
  if (prestamo.renovacionesDisponibles <= 0) {
    if (prestamo.renovacionesUsadas >= 1) {
      return 'Ya utilizaste tu única renovación';
    }
    return prestamo.motivoNoRenovable?.trim() || 'Sin renovaciones disponibles.';
  }
  if (prestamo.puedeRenovarse === false) {
    const fechaFormateada = formatearFechaHabilitacion(prestamo.fechaHabilitacionRenovacion);
    if (fechaFormateada) {
      return `Disponible a partir del ${fechaFormateada}`;
    }
    return (
      prestamo.motivoNoRenovable?.trim() ||
      'Disponible dentro de los últimos 3 días antes del vencimiento.'
    );
  }

  return null;
}
