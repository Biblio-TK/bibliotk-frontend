import type { MultaDetalladaDto } from '../../../core/api/models/multa-detallada-dto';
import type { PanelLectorPrestamosDto } from '../../../core/api/models/panel-lector-prestamos-dto';
import type { PrestamoDetalladoDto } from '../../../core/api/models/prestamo-detallado-dto';

export function crearPrestamo(cambios: Partial<PrestamoDetalladoDto> = {}): PrestamoDetalladoDto {
  return {
    bibliotecarioRecepcionId: null,
    bibliotecarioSalidaId: null,
    creadoOffline: false,
    devueltoConDanos: false,
    diasRestantes: 8,
    diasRetraso: 0,
    ejemplar: {
      autor: 'Erich Gamma',
      codigoInventario: 'INV-1',
      estado: 'PRESTADO',
      estante: 'Estante 04',
      id: 'e1',
      isbn: '9780201633610',
      libroId: 'l1',
      pasillo: 'Pasillo A-02',
      portadaUrl: '',
      signaturaTopografica: '600 ERI.D 2026',
      titulo: 'Design Patterns',
    },
    estado: 'ACTIVO',
    estatusVigencia: 'EN_TIEMPO',
    fechaDevolucionReal: null,
    fechaHabilitacionRenovacion: null,
    fechaLimite: '2026-12-02T18:00:00.000Z',
    fechaPrestamo: '2026-11-18T18:00:00.000Z',
    id: 'p1',
    lector: {} as PrestamoDetalladoDto['lector'],
    motivoNoRenovable: null,
    notasDevolucion: null,
    puedeRenovarse: true,
    renovacionesDisponibles: 1,
    renovacionesUsadas: 0,
    ...cambios,
  };
}

export function crearPanel(
  cambios: Partial<PanelLectorPrestamosDto> = {},
): PanelLectorPrestamosDto {
  return {
    cupoMaximo: 3,
    historialLectura: [],
    multasPendientesTotal: 0,
    prestamosActivos: [crearPrestamo()],
    prestamosActivosCount: 1,
    proximosAVencerCount: 0,
    vencidosCount: 0,
    ...cambios,
  };
}

export function crearMulta(cambios: Partial<MultaDetalladaDto> = {}): MultaDetalladaDto {
  return {
    createdAt: '2026-11-17T18:00:00.000Z',
    diasRetraso: 0,
    estado: 'PENDIENTE',
    fechaResolucion: null,
    folioReciboEfectivo: null,
    gestionadaPorId: null,
    id: 'm1',
    justificacionCondonacion: null,
    lector: {} as MultaDetalladaDto['lector'],
    material: {} as MultaDetalladaDto['material'],
    monto: 500,
    motivo: 'DANO_MATERIAL',
    prestamo: {} as MultaDetalladaDto['prestamo'],
    prestamoId: 'h1',
    updatedAt: '2026-11-17T18:00:00.000Z',
    usuarioId: 'u1',
    ...cambios,
  };
}
