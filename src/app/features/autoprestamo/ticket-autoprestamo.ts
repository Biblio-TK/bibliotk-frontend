/** Contenido del QR del ticket de autopréstamo: prefijo y el folio de la solicitud pendiente. */
const PREFIJO = 'BIBLIOTK-AP:';
const FOLIO = /^AP-[0-9A-F]{4,16}$/i;

export function codificarTicket(folio: string): string {
  return `${PREFIJO}${folio}`;
}

/**
 * Devuelve el folio (`AP-…`) del QR o del texto escrito en mostrador,
 * o `null` si el texto no es un ticket de autopréstamo de Biblio-TK.
 */
export function leerTicket(texto: string): string | null {
  const limpio = texto.trim();
  const folio = limpio.startsWith(PREFIJO) ? limpio.slice(PREFIJO.length).trim() : limpio;
  return FOLIO.test(folio) ? folio.toUpperCase() : null;
}
