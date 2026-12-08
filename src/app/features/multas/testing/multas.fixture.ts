import type { MultaDetalladaDto } from '../../../core/api/models/multa-detallada-dto';
import type { PaginatedMultasResponseDto } from '../../../core/api/models/paginated-multas-response-dto';

export function crearMultaAdmin(cambios: Partial<MultaDetalladaDto> = {}): MultaDetalladaDto {
  return {
    createdAt: '2026-11-20T18:00:00.000Z',
    diasRetraso: 6,
    estado: 'PENDIENTE',
    fechaResolucion: null,
    folioReciboEfectivo: null,
    gestionadaPorId: null,
    id: 'm1',
    justificacionCondonacion: null,
    lector: {
      apellidos: 'Pérez',
      email: 'juan@ejemplo.test',
      id: 'u1',
      matriculaOIdentificador: '20230118',
      nombre: 'Juan',
      nombreCompleto: 'Juan Pérez',
    },
    material: {
      codigoInventario: 'INV-1',
      ejemplarId: 'e1',
      isbn: null,
      libroId: 'l1',
      signaturaTopografica: 'QA 303 .C35',
      titulo: 'Cálculo Integral Multivariable',
    },
    monto: 60,
    motivo: 'RETRASO',
    prestamo: {
      estado: 'VENCIDO',
      fechaDevolucionReal: null,
      fechaLimite: '2026-11-14T18:00:00.000Z',
      fechaPrestamo: '2026-11-01T18:00:00.000Z',
      id: 'p1',
    },
    prestamoId: 'p1',
    updatedAt: '2026-11-20T18:00:00.000Z',
    usuarioId: 'u1',
    ...cambios,
  };
}

export function paginaMultas(
  items: MultaDetalladaDto[],
  page = 1,
  totalPages = 1,
  totalItems = items.length,
): PaginatedMultasResponseDto {
  return {
    items,
    meta: {
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
      limit: 10,
      page,
      totalItems,
      totalPages,
    },
  };
}
