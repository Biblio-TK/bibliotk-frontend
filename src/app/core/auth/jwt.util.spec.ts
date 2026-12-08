import { esTokenVigente, expiracionTokenMs, leerPayloadJwt } from './jwt.util';
import { crearJwtDePrueba } from './testing/jwt.fixture';

describe('jwt.util', () => {
  const ahora = Date.UTC(2026, 11, 8, 12, 0, 0);

  it('lee el payload base64url del JWT, incluidos caracteres no ASCII', () => {
    const token = crearJwtDePrueba({ sub: 'u1', rol: 'BIBLIOTECARIO', nombre: 'Señora Núñez' });

    expect(leerPayloadJwt(token)).toMatchObject({
      sub: 'u1',
      rol: 'BIBLIOTECARIO',
      nombre: 'Señora Núñez',
    });
  });

  it('devuelve null para tokens mal formados', () => {
    expect(leerPayloadJwt('no-es-un-jwt')).toBeNull();
    expect(leerPayloadJwt('a.%%%.c')).toBeNull();
    expect(leerPayloadJwt('')).toBeNull();
  });

  it('convierte exp (segundos) a milisegundos', () => {
    const token = crearJwtDePrueba({ exp: 1_800_000_000 });

    expect(expiracionTokenMs(token)).toBe(1_800_000_000_000);
  });

  it('considera vigente solo un token con exp futuro', () => {
    const vigente = crearJwtDePrueba({ exp: ahora / 1000 + 60 });
    const vencido = crearJwtDePrueba({ exp: ahora / 1000 - 1 });
    const sinExp = crearJwtDePrueba({ sub: 'u1' });

    expect(esTokenVigente(vigente, ahora)).toBe(true);
    expect(esTokenVigente(vencido, ahora)).toBe(false);
    expect(esTokenVigente(sinExp, ahora)).toBe(false);
    expect(esTokenVigente(null, ahora)).toBe(false);
    expect(esTokenVigente('basura', ahora)).toBe(false);
  });
});
