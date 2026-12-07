import { Injectable, inject, signal } from '@angular/core';
import { type Observable, Subject, takeUntil } from 'rxjs';
import { Api } from '../../../core/api/api';
import {
  BuscarLibrosCatalogo$Params,
  buscarLibrosCatalogo,
} from '../../../core/api/fn/catalogo/buscar-libros-catalogo';
import { listarCategoriasCatalogo } from '../../../core/api/fn/catalogo/listar-categorias-catalogo';
import { obtenerDetalleLibroCatalogo } from '../../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { obtenerRecomendacionesPorLector } from '../../../core/api/fn/catalogo/obtener-recomendaciones-por-lector';
import { obtenerRecomendacionesPorLibro } from '../../../core/api/fn/catalogo/obtener-recomendaciones-por-libro';
import type { CategoriaCatalogoDto } from '../../../core/api/models/categoria-catalogo-dto';
import type { FichaDetalladaLibroDto } from '../../../core/api/models/ficha-detallada-libro-dto';
import type { MetadatosPaginacionCatalogoDto } from '../../../core/api/models/metadatos-paginacion-catalogo-dto';
import type { TarjetaLibroCatalogoDto } from '../../../core/api/models/tarjeta-libro-catalogo-dto';
import { mensajeDeError } from '../../../core/services/api-error.util';
import {
  EtiquetaDisponibilidad,
  FormatoCatalogo,
  LibroCatalogo,
  LibroRecomendado,
  MOTIVOS_RECOMENDACION,
  MotivoRecomendacion,
  OrdenCatalogo,
} from '../models/libro-catalogo';

export const LIBROS_POR_PAGINA = 12;
const RECOMENDACIONES = 6;

/** Convierte la tarjeta del backend en el libro que pinta la tarjeta, sin inventar ubicación. */
export function aLibroCatalogo(dto: TarjetaLibroCatalogoDto): LibroCatalogo {
  const ubicacion = dto.ubicacionesDisponibles[0];
  const disponibilidad = dto.disponibilidad;
  return {
    id: dto.id,
    titulo: dto.titulo,
    autor: dto.autores.map((autor) => autor.nombreCompleto).join(', ') || 'Autor no registrado',
    isbn: dto.isbn ?? undefined,
    editorial: dto.editorial ?? undefined,
    anioPublicacion: dto.anioPublicacion ?? undefined,
    categoria: dto.categoria?.nombre,
    formato: dto.formato,
    portadaUrl: dto.portadaUrl || undefined,
    availableCopies: disponibilidad.copiasDisponibles,
    loanedCopies: disponibilidad.copiasPrestadas,
    totalCopies: disponibilidad.copiasTotales,
    etiquetaDisponibilidad: disponibilidad.etiquetaDisponibilidad,
    ubicacionPasillo: ubicacion?.pasillo ?? null,
    ubicacionEstante: ubicacion?.estante ?? null,
  };
}

function aRecomendado(
  dto: TarjetaLibroCatalogoDto & { motivoRecomendacion: MotivoRecomendacion },
): LibroRecomendado {
  return { ...aLibroCatalogo(dto), motivo: MOTIVOS_RECOMENDACION[dto.motivoRecomendacion] };
}

/**
 * `buscarLibrosCatalogo` que se corta al emitir `cancelacion`: al desuscribirse, HttpClient
 * aborta la petición en vuelo. Conserva `PATH` para identificar la operación.
 */
export function buscarLibrosCancelable(cancelacion: Observable<void>): typeof buscarLibrosCatalogo {
  const fn = ((http, rootUrl, params, context) =>
    buscarLibrosCatalogo(http, rootUrl, params, context).pipe(
      takeUntil(cancelacion),
    )) as typeof buscarLibrosCatalogo;
  fn.PATH = buscarLibrosCatalogo.PATH;
  return fn;
}

/** Catálogo público: búsqueda y filtros en el servidor sobre `/catalogo/*`. */
@Injectable({ providedIn: 'root' })
export class CatalogoPublicoService {
  private readonly api = inject(Api);
  private peticion = 0;
  private cancelarEnVuelo: Subject<void> | null = null;

  readonly busqueda = signal('');
  readonly categoriaId = signal<number | null>(null);
  readonly formato = signal<FormatoCatalogo | null>(null);
  readonly disponibilidad = signal<EtiquetaDisponibilidad | null>(null);
  readonly orden = signal<OrdenCatalogo>('RELEVANCIA');
  readonly pagina = signal(1);

  readonly libros = signal<LibroCatalogo[]>([]);
  readonly meta = signal<MetadatosPaginacionCatalogoDto | null>(null);
  readonly categorias = signal<CategoriaCatalogoDto[]>([]);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);

  async cargar(): Promise<void> {
    const id = ++this.peticion;
    this.cancelarPeticionEnVuelo();
    const cancelacion = new Subject<void>();
    let cancelada = false;
    cancelacion.subscribe(() => (cancelada = true));
    this.cancelarEnVuelo = cancelacion;
    this.cargando.set(true);
    this.error.set(null);

    try {
      const respuesta = await this.api.invoke(
        buscarLibrosCancelable(cancelacion),
        this.parametros(),
      );
      if (id !== this.peticion) {
        return;
      }
      this.libros.set(respuesta.items.map(aLibroCatalogo));
      this.meta.set(respuesta.meta);
    } catch (error) {
      if (id !== this.peticion || cancelada) {
        return;
      }
      this.libros.set([]);
      this.meta.set(null);
      this.error.set(mensajeDeError(error, 'No se pudo cargar el catálogo.'));
    } finally {
      if (id === this.peticion) {
        this.cargando.set(false);
        this.cancelarEnVuelo = null;
      }
    }
  }

  /** Aborta la búsqueda HTTP en curso; su respuesta ya no se esperaría. */
  cancelarPeticionEnVuelo(): void {
    if (this.cancelarEnVuelo) {
      this.cancelarEnVuelo.next();
      this.cancelarEnVuelo.complete();
      this.cancelarEnVuelo = null;
    }
  }

  async cargarCategorias(): Promise<void> {
    try {
      this.categorias.set(await this.api.invoke(listarCategoriasCatalogo, {}));
    } catch {
      this.categorias.set([]);
    }
  }

  detalle(id: string): Promise<FichaDetalladaLibroDto> {
    return this.api.invoke(obtenerDetalleLibroCatalogo, { id });
  }

  async recomendacionesLibro(id: string): Promise<LibroRecomendado[]> {
    const lista = await this.api.invoke(obtenerRecomendacionesPorLibro, {
      id,
      limit: RECOMENDACIONES,
    });
    return lista.map(aRecomendado);
  }

  async recomendacionesLector(usuarioId: string): Promise<LibroRecomendado[]> {
    const lista = await this.api.invoke(obtenerRecomendacionesPorLector, {
      usuarioId,
      limit: RECOMENDACIONES,
    });
    return lista.map(aRecomendado);
  }

  private parametros(): BuscarLibrosCatalogo$Params {
    const params: BuscarLibrosCatalogo$Params = {
      page: this.pagina(),
      limit: LIBROS_POR_PAGINA,
      orden: this.orden(),
    };
    const busqueda = this.busqueda().trim();
    if (busqueda) params.busqueda = busqueda;
    const categoriaId = this.categoriaId();
    if (categoriaId !== null) params.categoriaId = categoriaId;
    const formato = this.formato();
    if (formato) params.formato = formato;
    const disponibilidad = this.disponibilidad();
    if (disponibilidad) params.disponibilidad = disponibilidad;
    return params;
  }
}
