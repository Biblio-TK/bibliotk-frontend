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

/** Extrae el código de error de negocio (`error.error.code`) si viene en la respuesta HTTP. */
export function codigoDeError(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const body = (error as Record<string, unknown>)['error'];
  if (typeof body !== 'object' || body === null) {
    return null;
  }

  const code = (body as Record<string, unknown>)['code'];
  return typeof code === 'string' && code.trim().length > 0 ? code.trim() : null;
}

/** Extrae el código de estado HTTP (`error.status`) si existe en el error. */
export function estadoHttpDeError(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const status = (error as Record<string, unknown>)['status'];
  return typeof status === 'number' && Number.isFinite(status) ? status : null;
}
