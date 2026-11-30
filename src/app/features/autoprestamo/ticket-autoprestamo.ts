/** Contenido del QR del ticket de autopréstamo: prefijo y los ids de los préstamos. */
const PREFIJO = 'BIBLIOTK-AP:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function codificarTicket(idsPrestamo: readonly string[]): string {
  return `${PREFIJO}${idsPrestamo.join(',')}`;
}

/** Devuelve los ids del ticket, o `null` si el texto no es un ticket de Biblio-TK. */
export function leerTicket(texto: string): string[] | null {
  const limpio = texto.trim();
  if (!limpio.startsWith(PREFIJO)) {
    return null;
  }

  const ids = limpio
    .slice(PREFIJO.length)
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  return ids.length > 0 && ids.every((id) => UUID.test(id)) ? ids : null;
}

export function folioDe(idsPrestamo: readonly string[]): string {
  return `AP-${(idsPrestamo[0] ?? '').slice(0, 8).toUpperCase()}`;
}
