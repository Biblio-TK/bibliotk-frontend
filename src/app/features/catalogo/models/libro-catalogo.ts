import type { BookCardItem } from '../../../shared/components/book-card/book-card.component';

export type EtiquetaDisponibilidad = 'DISPONIBLE_AHORA' | 'PRESTAMO_EN_SALA' | 'NO_DISPONIBLE';
export type FormatoCatalogo = 'FISICO' | 'DIGITAL';
export type OrdenCatalogo = 'RELEVANCIA' | 'TITULO_ASC' | 'ANIO_DESC' | 'MAS_RECIENTES';
export type MotivoRecomendacion =
  'MISMO_AUTOR' | 'MISMA_CATEGORIA' | 'AUTOR_Y_CATEGORIA' | 'DESTACADO_CATALOGO';

/** Libro del catálogo público listo para la tarjeta. */
export interface LibroCatalogo extends BookCardItem {
  etiquetaDisponibilidad: EtiquetaDisponibilidad;
  ubicacionPasillo: string | null;
  ubicacionEstante: string | null;
}

export interface LibroRecomendado extends LibroCatalogo {
  motivo: string;
}

export const MOTIVOS_RECOMENDACION: Record<MotivoRecomendacion, string> = {
  MISMO_AUTOR: 'Del mismo autor',
  MISMA_CATEGORIA: 'De la misma categoría',
  AUTOR_Y_CATEGORIA: 'Mismo autor y categoría',
  DESTACADO_CATALOGO: 'Destacado del catálogo',
};

export const ETIQUETAS_DISPONIBILIDAD: Record<EtiquetaDisponibilidad, string> = {
  DISPONIBLE_AHORA: 'Disponible ahora',
  PRESTAMO_EN_SALA: 'Solo consulta en sala',
  NO_DISPONIBLE: 'No disponible',
};
