import { FormControl } from '@angular/forms';
import {
  contrasenaRobusta,
  fechaNoPasada,
  finDelDiaLocalIso,
  hoyLocal,
} from './usuario.validators';

describe('validadores de usuario', () => {
  describe('contrasenaRobusta', () => {
    const validar = (valor: string): unknown => contrasenaRobusta(new FormControl(valor));

    it('deja pasar un valor vacío (lo decide Validators.required)', () => {
      expect(validar('')).toBeNull();
    });

    it.each(['ClaveSegura1!', 'Biblio-TK2026', 'aB3#aB3#', 'Con espacio 1!'])(
      'acepta %s',
      (valor) => {
        expect(validar(valor)).toBeNull();
      },
    );

    it.each([
      ['corta', 'aB3#aB3'],
      ['sin mayúscula', 'clavesegura1!'],
      ['sin minúscula', 'CLAVESEGURA1!'],
      ['sin número', 'ClaveSegura!'],
      ['sin carácter especial', 'ClaveSegura1'],
      ['con solo un espacio como especial', 'Clave Segura1'],
      ['de más de 72 caracteres', `Aa1!${'x'.repeat(69)}`],
    ])('rechaza una contraseña %s', (_caso, valor) => {
      expect(validar(valor)).toEqual({ contrasenaDebil: true });
    });
  });

  describe('fechas de vigencia', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 11, 3, 20, 30));
    });

    afterEach(() => vi.useRealTimers());

    it('hoyLocal usa la fecha local', () => {
      expect(hoyLocal()).toBe('2026-12-03');
    });

    it.each([
      ['', null],
      ['2026-12-03', null],
      ['2027-01-15', null],
      ['2026-12-02', { fechaPasada: true }],
      ['2020-01-01', { fechaPasada: true }],
    ])('fechaNoPasada(%s)', (valor, esperado) => {
      expect(fechaNoPasada(new FormControl(valor))).toEqual(esperado);
    });

    it('envía el fin del día local, que sigue siendo futuro aunque ya sea de noche', () => {
      const iso = finDelDiaLocalIso('2026-12-03');

      expect(iso).toBe(new Date(2026, 11, 3, 23, 59, 59).toISOString());
      expect(new Date(iso!).getTime()).toBeGreaterThan(Date.now());
    });

    it('devuelve null para fechas mal formadas', () => {
      expect(finDelDiaLocalIso('')).toBeNull();
      expect(finDelDiaLocalIso('03/12/2026')).toBeNull();
    });
  });
});
