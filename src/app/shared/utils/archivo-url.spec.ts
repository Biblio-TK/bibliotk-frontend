import { environment } from '../../../environments/environment';
import { resolverUrlArchivo } from './archivo-url';

describe('resolverUrlArchivo', () => {
  it('resuelve las rutas /uploads contra la URL del backend', () => {
    expect(resolverUrlArchivo('/uploads/usuarios/a.jpg')).toBe(
      `${environment.apiUrl.replace(/\/+$/, '')}/uploads/usuarios/a.jpg`,
    );
  });

  it('deja intactas las URLs absolutas, data y blob', () => {
    for (const url of ['https://cdn.test/a.jpg', 'data:image/png;base64,AA', 'blob:x']) {
      expect(resolverUrlArchivo(url)).toBe(url);
    }
  });

  it('devuelve null para valores vacíos', () => {
    expect(resolverUrlArchivo(null)).toBeNull();
    expect(resolverUrlArchivo(undefined)).toBeNull();
    expect(resolverUrlArchivo('  ')).toBeNull();
  });
});
