/**
 * Lectura del payload de un JWT en el cliente. No verifica la firma: solo sirve para conocer
 * la vigencia (`exp`) y el rol emitido por el servidor, que es quien valida el token en cada petición.
 */
export interface PayloadJwt {
  sub?: string;
  rol?: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR';
  /** Expiración en segundos desde epoch. */
  exp?: number;
  [clave: string]: unknown;
}

export function leerPayloadJwt(token: string | null | undefined): PayloadJwt | null {
  const segmento = token?.split('.')[1];
  if (!segmento) {
    return null;
  }

  try {
    const base64 = segmento.replace(/-/g, '+').replace(/_/g, '/');
    const binario = atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='));
    const bytes = Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof payload === 'object' && payload !== null ? (payload as PayloadJwt) : null;
  } catch {
    return null;
  }
}

/** Momento de expiración del token en milisegundos, o `null` si no lo declara. */
export function expiracionTokenMs(token: string | null | undefined): number | null {
  const exp = leerPayloadJwt(token)?.exp;
  return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null;
}

export function esTokenVigente(token: string | null | undefined, ahora = Date.now()): boolean {
  const expiracion = expiracionTokenMs(token);
  return expiracion !== null && expiracion > ahora;
}
