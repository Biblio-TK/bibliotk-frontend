/** Extrae el mensaje que envió el backend en el cuerpo del error, o devuelve el texto alterno. */
export function mensajeDeError(error: unknown, porDefecto: string): string {
  if (typeof error !== 'object' || error === null) {
    return porDefecto;
  }

  const body = (error as Record<string, unknown>)['error'];
  if (typeof body !== 'object' || body === null) {
    return porDefecto;
  }

  const message = (body as Record<string, unknown>)['message'];
  if (Array.isArray(message) && message.length > 0) {
    return message.map((item) => String(item)).join(' ');
  }

  return typeof message === 'string' && message.trim().length > 0 ? message : porDefecto;
}
