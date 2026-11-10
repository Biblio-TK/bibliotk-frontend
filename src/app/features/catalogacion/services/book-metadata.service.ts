import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defer, from, map, of } from 'rxjs';
import { Api } from '../../../core/api/api';
import { lookupBookByIsbn } from '../../../core/api/fn/libros/lookup-book-by-isbn';
import { BookMetadataDto } from '../../../core/api/models/book-metadata-dto';
import { CategoriaDTO, LibroMetadatosDTO } from '../models/libro.model';

export interface MetadataSearchResult {
  data: LibroMetadatosDTO | null;
  source: string;
  latencyMs: number;
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class BookMetadataService {
  private readonly api = inject(Api);

  // Categorías de clasificación estándar de biblioteca (Dewey)
  public readonly CATEGORIAS_DEFAULT: CategoriaDTO[] = [
    { id: 1, nombre: '000 - Computer Science, Information & General Works', codigoDewey: '000' },
    { id: 2, nombre: '100 - Philosophy & Psychology', codigoDewey: '100' },
    { id: 3, nombre: '200 - Religion', codigoDewey: '200' },
    { id: 4, nombre: '300 - Social Sciences', codigoDewey: '300' },
    { id: 5, nombre: '400 - Language & Linguistics', codigoDewey: '400' },
    { id: 6, nombre: '500 - Pure Sciences (Math, Physics, Bio)', codigoDewey: '500' },
    {
      id: 7,
      nombre: '600 - Technology & Applied Sciences (Engineering, Software)',
      codigoDewey: '600',
    },
    { id: 8, nombre: '700 - Arts & Recreation', codigoDewey: '700' },
    { id: 9, nombre: '800 - Literature', codigoDewey: '800' },
    { id: 10, nombre: '900 - History & Geography', codigoDewey: '900' },
  ];

  /**
   * Limpia y normaliza el ISBN ingresado (elimina guiones y espacios).
   */
  public cleanIsbn(raw: string): string {
    return raw.replace(/[-\s]/g, '').trim().toUpperCase();
  }

  /**
   * Consulta metadatos por ISBN a través del backend (`GET /libros/isbn/{isbn}`).
   *
   * El backend consulta primero el catálogo local y luego los proveedores externos
   * (Google Books / OpenLibrary) desde el servidor. Así se evitan:
   * - el 401 de Google Books por falta de API key en el navegador,
   * - los bloqueos CORS de OpenLibrary,
   * - y la exposición de credenciales en el frontend.
   */
  public fetchByIsbn(rawIsbn: string): Observable<MetadataSearchResult> {
    const cleanIsbn = this.cleanIsbn(rawIsbn);
    const startTime = performance.now();

    if (!cleanIsbn || cleanIsbn.length < 9) {
      return of({
        data: null,
        source: 'Ninguna',
        latencyMs: 0,
        error: 'El código de ISBN debe tener al menos 9 a 13 dígitos válidos.',
      });
    }

    return defer(() => from(this.api.invoke(lookupBookByIsbn, { isbn: cleanIsbn }))).pipe(
      map((response) => {
        const latencyMs = Math.round(performance.now() - startTime);

        if (!response.found || !response.metadata) {
          return {
            data: null,
            source: this.mapSource(response.source),
            latencyMs,
            error: 'No se encontraron registros bibliográficos para este ISBN.',
          };
        }

        return {
          data: this.mapApiMetadata(response.metadata),
          source: this.mapSource(response.source),
          latencyMs,
        };
      }),
      catchError((error: unknown) => {
        const latencyMs = Math.round(performance.now() - startTime);
        return of({
          data: null,
          source: 'Servicio de metadatos',
          latencyMs,
          error: this.describeError(error),
        });
      }),
    );
  }

  private mapApiMetadata(metadata: BookMetadataDto): LibroMetadatosDTO {
    const isbn = this.cleanIsbn(metadata.isbn);
    const autores = metadata.autor
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name.length > 0)
      .map((nombreCompleto, index) => ({
        nombreCompleto,
        esPrincipal: index === 0,
        rol: 'Autor',
      }));

    if (autores.length === 0) {
      autores.push({
        nombreCompleto: 'Autor Desconocido / Varios',
        esPrincipal: true,
        rol: 'Autor',
      });
    }

    return {
      isbn: isbn.length === 13 ? isbn : undefined,
      isbn10: isbn.length === 10 ? isbn : undefined,
      titulo: metadata.titulo,
      subtitulo: metadata.subtitulo || '',
      autores,
      editorial: metadata.editorial || '',
      anioPublicacion: metadata.anioPublicacion ?? undefined,
      edicion: '1ra Edición',
      idioma: this.normalizeLanguage(metadata.idioma),
      numeroPaginas: metadata.numeroPaginas ?? undefined,
      descripcion: metadata.descripcion || '',
      portadaUrl: metadata.portadaUrl || '',
      categoriaId: this.guessCategoryId(metadata.categoria),
      formato: 'FISICO',
      extraidoDeApi: true,
    };
  }

  private mapSource(source: string): string {
    switch (source) {
      case 'LOCAL_DB':
        return 'Catálogo local';
      case 'GOOGLE_BOOKS':
        return 'Google Books (servidor)';
      case 'OPEN_LIBRARY':
        return 'OpenLibrary (servidor)';
      default:
        return 'Sin resultados';
    }
  }

  private normalizeLanguage(language: string | null): string {
    if (!language) return 'Español';

    const normalized = language.trim().toLowerCase();
    if (normalized === 'en' || normalized === 'eng' || normalized === 'inglés') {
      return 'Inglés';
    }
    return language.trim();
  }

  private guessCategoryId(category: string | null): number {
    if (!category) return 7;

    const catLower = category.toLowerCase();
    if (
      catLower.includes('computer') ||
      catLower.includes('technology') ||
      catLower.includes('programming') ||
      catLower.includes('software')
    ) {
      return 7;
    }
    if (catLower.includes('science') || catLower.includes('math')) {
      return 6;
    }
    if (catLower.includes('history')) {
      return 10;
    }
    if (catLower.includes('fiction') || catLower.includes('literature')) {
      return 9;
    }
    return 7;
  }

  private describeError(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'status' in error) {
      const status = (error as { status?: number }).status;

      if (status === 0) {
        return 'No se pudo conectar con el servidor. Verifica que el backend esté en ejecución.';
      }
      if (status === 401) {
        return 'La sesión expiró o no es válida. Inicia sesión nuevamente.';
      }
      if (typeof status === 'number') {
        return `El servicio de metadatos respondió con estado ${status}.`;
      }
    }

    return 'Error al consultar el servicio de metadatos del backend.';
  }
}
