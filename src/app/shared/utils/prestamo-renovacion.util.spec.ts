import { crearPrestamo } from '../../features/lector/testing/prestamos.fixture';
import { formatearFechaHabilitacion, obtenerMotivoNoRenovable } from './prestamo-renovacion.util';

describe('prestamo-renovacion.util', () => {
  describe('formatearFechaHabilitacion', () => {
    it('retorna null para valores vacíos o inválidos', () => {
      expect(formatearFechaHabilitacion(null)).toBeNull();
      expect(formatearFechaHabilitacion(undefined)).toBeNull();
      expect(formatearFechaHabilitacion('   ')).toBeNull();
      expect(formatearFechaHabilitacion('fecha-invalida')).toBeNull();
      expect(formatearFechaHabilitacion('2026-02-30')).toBeNull();
    });

    it('formatea YYYY-MM-DD y medianoche UTC sin recorrer el día en zonas horarias negativas', () => {
      expect(formatearFechaHabilitacion('2026-11-29')).toBe('29/11/2026');
      expect(formatearFechaHabilitacion('2026-11-29T00:00:00.000Z')).toBe('29/11/2026');
    });

    it('formatea timestamps ISO con hora en DD/MM/AAAA', () => {
      expect(formatearFechaHabilitacion('2026-11-29T18:00:00.000Z')).toBe('29/11/2026');
    });
  });

  describe('obtenerMotivoNoRenovable', () => {
    it('prioriza préstamo vencido por estatusVigencia o por estado', () => {
      expect(
        obtenerMotivoNoRenovable(crearPrestamo({ estatusVigencia: 'VENCIDO' }), {
          tieneAdeudos: true,
        }),
      ).toBe('Préstamo vencido: devuélvelo en mostrador.');

      expect(obtenerMotivoNoRenovable(crearPrestamo({ estado: 'VENCIDO' }))).toBe(
        'Préstamo vencido: devuélvelo en mostrador.',
      );
    });

    it('indica cuando el préstamo ya fue devuelto', () => {
      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({ estado: 'DEVUELTO', estatusVigencia: 'DEVUELTO' }),
        ),
      ).toBe('El préstamo ya fue devuelto.');
    });

    it('indica adeudos pendientes cuando tieneAdeudos es true', () => {
      expect(obtenerMotivoNoRenovable(crearPrestamo(), { tieneAdeudos: true })).toBe(
        'Tienes adeudos pendientes.',
      );
    });

    it('informa que ya se utilizó la única renovación cuando renovacionesDisponibles <= 0 y renovacionesUsadas >= 1', () => {
      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            renovacionesDisponibles: 0,
            renovacionesUsadas: 1,
            puedeRenovarse: false,
          }),
        ),
      ).toBe('Ya utilizaste tu única renovación');
    });

    it('usa motivoNoRenovable o respaldo cuando renovacionesDisponibles <= 0 y renovacionesUsadas === 0', () => {
      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            renovacionesDisponibles: 0,
            renovacionesUsadas: 0,
            motivoNoRenovable: 'Sincronización offline pendiente.',
          }),
        ),
      ).toBe('Sincronización offline pendiente.');

      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            renovacionesDisponibles: 0,
            renovacionesUsadas: 0,
            motivoNoRenovable: null,
          }),
        ),
      ).toBe('Sin renovaciones disponibles.');
    });

    it('devuelve la fecha de habilitación formateada cuando puedeRenovarse es false', () => {
      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            puedeRenovarse: false,
            fechaHabilitacionRenovacion: '2026-11-29T18:00:00.000Z',
          }),
        ),
      ).toBe('Disponible a partir del 29/11/2026');
    });

    it('usa motivoNoRenovable o el mensaje por defecto de 3 días cuando puedeRenovarse es false sin fecha válida', () => {
      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            puedeRenovarse: false,
            fechaHabilitacionRenovacion: null,
            motivoNoRenovable: 'Fuera de ventana de renovación.',
          }),
        ),
      ).toBe('Fuera de ventana de renovación.');

      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            puedeRenovarse: false,
            fechaHabilitacionRenovacion: null,
            motivoNoRenovable: null,
          }),
        ),
      ).toBe('Disponible dentro de los últimos 3 días antes del vencimiento.');
    });

    it('devuelve null cuando puedeRenovarse es true, está en ventana y sin adeudos', () => {
      expect(
        obtenerMotivoNoRenovable(
          crearPrestamo({
            estatusVigencia: 'POR_VENCER',
            diasRestantes: 2,
            puedeRenovarse: true,
            renovacionesDisponibles: 1,
          }),
        ),
      ).toBeNull();
    });
  });
});
