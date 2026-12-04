import { environment } from '../../../environments/environment';

/**
 * El backend devuelve los archivos subidos como rutas relativas a su propio origen
 * (`/uploads/usuarios/<archivo>`). Las resuelve contra `apiUrl`; cualquier otra URL
 * (absoluta, `data:` o `blob:`) se deja igual.
 */
export function resolverUrlArchivo(url: string | null | undefined): string | null {
  const valor = url?.trim();
  if (!valor) {
    return null;
  }
  if (valor.startsWith('/uploads/')) {
    return `${environment.apiUrl.replace(/\/+$/, '')}${valor}`;
  }
  return valor;
}
