import type { FichaDetalladaLibroDto } from '../../../core/api/models/ficha-detallada-libro-dto';
import type { TarjetaLibroCatalogoDto } from '../../../core/api/models/tarjeta-libro-catalogo-dto';

export function crearTarjeta(
  cambios: Partial<TarjetaLibroCatalogoDto> = {},
): TarjetaLibroCatalogoDto {
  return {
    anioPublicacion: 1995,
    autores: [
      { id: 1, nombreCompleto: 'Erich Gamma', esAutorPrincipal: true },
      { id: 2, nombreCompleto: 'Richard Helm', esAutorPrincipal: false },
    ],
    categoria: { id: 5, nombre: 'Tecnología', descripcion: null },
    categoriaId: 5,
    descripcion: 'Patrones de diseño orientados a objetos.',
    disponibilidad: {
      copiasDisponibles: 2,
      copiasEnReparacion: 0,
      copiasPrestadas: 1,
      copiasSoloSala: 0,
      copiasTotales: 3,
      etiquetaDisponibilidad: 'DISPONIBLE_AHORA',
    },
    edicion: '1ra',
    editorial: 'Addison-Wesley',
    formato: 'FISICO',
    id: 'l1',
    idioma: 'Español',
    isbn: '9780201633610',
    numeroPaginas: 395,
    portadaUrl: 'https://ejemplo.test/portada.jpg',
    subtitulo: null,
    titulo: 'Design Patterns',
    ubicacionesDisponibles: [
      {
        pasillo: 'A-02',
        estante: '04',
        nivelRepisa: 'Repisa 3',
        signaturaTopografica: '005.1 GAM',
      },
    ],
    urlRecursoDigital: null,
    ...cambios,
  };
}

export function crearFicha(cambios: Partial<FichaDetalladaLibroDto> = {}): FichaDetalladaLibroDto {
  const { autores, ...resto } = crearTarjeta();
  return {
    ...resto,
    autores: autores.map((autor) => ({ ...autor, biografia: null })),
    ejemplares: [
      {
        id: 'e1',
        codigoInventario: 'BTK-2026-001',
        estado: 'DISPONIBLE',
        pasillo: 'A-02',
        estante: '04',
        nivelRepisa: 'Repisa 3',
        signaturaTopografica: '005.1 GAM',
      },
      {
        id: 'e2',
        codigoInventario: 'BTK-2026-002',
        estado: 'PRESTADO',
        pasillo: 'A-02',
        estante: '04',
        nivelRepisa: null,
        signaturaTopografica: '005.1 GAM',
      },
    ],
    ...cambios,
  } as FichaDetalladaLibroDto;
}
