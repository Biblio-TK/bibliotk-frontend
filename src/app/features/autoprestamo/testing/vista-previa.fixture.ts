import type { PreviewEjemplarPrestamoDto } from '../../../core/api/models/preview-ejemplar-prestamo-dto';

export const ISBN_ALGORITMOS = '9780262033848';
export const CODIGO_PRESTADO = 'BTK-2026-PRE';
export const CODIGO_INEXISTENTE = 'BTK-2026-NOEXISTE';

export function crearVistaPrevia(
  cambios: Partial<PreviewEjemplarPrestamoDto> = {},
): PreviewEjemplarPrestamoDto {
  return {
    ejemplarId: 'e0',
    libroId: 'l1',
    titulo: 'Introducción a los Algoritmos',
    autores: ['Thomas H. Cormen', 'Charles E. Leiserson'],
    isbn: ISBN_ALGORITMOS,
    portadaUrl: 'https://covers.example.test/algoritmos.jpg',
    codigoInventario: 'BTK-2026-000',
    signaturaTopografica: '005.13 COR',
    pasillo: 'A-02',
    estante: '04',
    nivelRepisa: null,
    estado: 'DISPONIBLE',
    disponibleParaPrestamo: true,
    ...cambios,
  };
}

/**
 * Responde como `GET /prestamos/preview-ejemplar`: por ISBN devuelve siempre el primer
 * ejemplar disponible; 404 si no existe y 409 si el ejemplar no está disponible.
 */
export function responderVistaPrevia(codigo: string): Promise<PreviewEjemplarPrestamoDto> {
  if (codigo === ISBN_ALGORITMOS) {
    return Promise.resolve(crearVistaPrevia());
  }
  if (codigo === CODIGO_INEXISTENTE) {
    return Promise.reject({
      status: 404,
      error: {
        message:
          'No se encontró ningún ejemplar o libro con el código de inventario o ISBN proporcionado.',
      },
    });
  }
  if (codigo === CODIGO_PRESTADO) {
    return Promise.reject({
      status: 409,
      error: {
        message: `El ejemplar "${CODIGO_PRESTADO}" se encuentra actualmente prestado y no está disponible para autopréstamo.`,
      },
    });
  }
  return Promise.resolve(crearVistaPrevia({ codigoInventario: codigo, ejemplarId: codigo }));
}
