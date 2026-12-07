import type { EjemplarSolicitudAutoprestamoDto } from '../../../core/api/models/ejemplar-solicitud-autoprestamo-dto';
import type { SolicitudAutoprestamoDetalladaDto } from '../../../core/api/models/solicitud-autoprestamo-detallada-dto';

export const SOLICITUD_ID = '770e8400-e29b-41d4-a716-446655440000';
export const FOLIO = 'AP-A1B2C3D4';

export function crearEjemplarSolicitud(
  cambios: Partial<EjemplarSolicitudAutoprestamoDto> = {},
): EjemplarSolicitudAutoprestamoDto {
  return {
    id: 'det-1',
    ejemplarId: 'ej-1',
    codigoInventario: 'BTK-2026-101',
    signaturaTopografica: '005.13 COR',
    pasillo: 'A-02',
    estante: '04',
    estadoEjemplar: 'DISPONIBLE',
    libroId: 'l1',
    titulo: 'Introducción a los Algoritmos',
    autor: 'Thomas H. Cormen',
    isbn: '9780262033848',
    portadaUrl: '/images/book-placeholder.svg',
    autorizado: false,
    prestamoId: null,
    ...cambios,
  };
}

export function crearSolicitud(
  cambios: Partial<SolicitudAutoprestamoDetalladaDto> = {},
): SolicitudAutoprestamoDetalladaDto {
  return {
    id: SOLICITUD_ID,
    folio: FOLIO,
    estado: 'PENDIENTE',
    createdAt: '2026-12-07T17:00:00.000Z',
    expiraEn: '2026-12-07T17:30:00.000Z',
    autorizadaEn: null,
    canceladaEn: null,
    motivoCancelacion: null,
    bibliotecarioAutorizadorId: null,
    lector: {
      id: 'u1',
      nombreCompleto: 'Alejandro Morales',
      matriculaOIdentificador: '20210482',
      email: 'a@ejemplo.test',
      carreraOArea: null,
    },
    ejemplares: [crearEjemplarSolicitud()],
    ...cambios,
  };
}
