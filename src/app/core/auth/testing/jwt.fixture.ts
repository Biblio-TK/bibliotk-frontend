/** Construye un JWT sin firma válida, suficiente para que el cliente lea su payload en pruebas. */
export function crearJwtDePrueba(payload: Record<string, unknown>): string {
  const base64Url = (valor: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(valor));
    let binario = '';
    bytes.forEach((byte) => (binario += String.fromCharCode(byte)));
    return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  return `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url(payload)}.firma-de-prueba`;
}
