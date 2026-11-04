import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { CategoriaDTO, LibroMetadatosDTO } from '../models/libro.model';

export interface MetadataSearchResult {
  data: LibroMetadatosDTO | null;
  source: string;
  latencyMs: number;
  error?: string;
}

interface GoogleBooksResponse {
  items?: {
    volumeInfo: {
      title?: string;
      subtitle?: string;
      authors?: string[];
      publisher?: string;
      publishedDate?: string;
      description?: string;
      pageCount?: number;
      language?: string;
      imageLinks?: {
        thumbnail?: string;
        smallThumbnail?: string;
        medium?: string;
        large?: string;
      };
      industryIdentifiers?: {
        type: string;
        identifier: string;
      }[];
      categories?: string[];
    };
  }[];
}

interface OpenLibraryBook {
  title?: string;
  subtitle?: string;
  authors?: { name: string }[];
  publishers?: { name: string }[];
  publish_date?: string;
  number_of_pages?: number;
  cover?: {
    large?: string;
    medium?: string;
    small?: string;
  };
}

type OpenLibraryResponse = Record<string, OpenLibraryBook>;

@Injectable({ providedIn: 'root' })
export class BookMetadataService {
  private readonly http = inject(HttpClient);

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
   * Limpia y normaliza el ISBN ingresado (elimina guiones y espacios)
   */
  public cleanIsbn(raw: string): string {
    return raw.replace(/[-\s]/g, '').trim();
  }

  /**
   * Consulta por ISBN primero a Google Books API y, si no retorna resultados, falla a OpenLibrary API.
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

    const googleUrl = `https://www.googleapis.com/books/v1/volumes?q=isbn:${cleanIsbn}`;

    return this.http.get<GoogleBooksResponse>(googleUrl).pipe(
      switchMap((res) => {
        const latencyMs = Math.round(performance.now() - startTime);

        if (res.items && res.items.length > 0) {
          const info = res.items[0].volumeInfo;
          const mapped = this.mapGoogleBooksData(info, cleanIsbn);
          return of({
            data: mapped,
            source: 'Google Books API',
            latencyMs,
          });
        }

        // Fallback a OpenLibrary
        return this.fetchFromOpenLibrary(cleanIsbn, startTime);
      }),
      catchError(() => {
        // Fallback a OpenLibrary si Google da error
        return this.fetchFromOpenLibrary(cleanIsbn, startTime);
      }),
    );
  }

  private fetchFromOpenLibrary(
    cleanIsbn: string,
    startTime: number,
  ): Observable<MetadataSearchResult> {
    const key = `ISBN:${cleanIsbn}`;
    const openLibraryUrl = `https://openlibrary.org/api/books?bibkeys=${key}&jscmd=data&format=json`;

    return this.http.get<OpenLibraryResponse>(openLibraryUrl).pipe(
      map((res) => {
        const latencyMs = Math.round(performance.now() - startTime);
        const bookData = res[key];

        if (!bookData || !bookData.title) {
          return {
            data: null,
            source: 'OpenLibrary API',
            latencyMs,
            error: 'No se encontraron registros bibliográficos en APIs públicas para este ISBN.',
          };
        }

        const mapped: LibroMetadatosDTO = {
          isbn: cleanIsbn.length === 13 ? cleanIsbn : undefined,
          isbn10: cleanIsbn.length === 10 ? cleanIsbn : undefined,
          titulo: bookData.title || '',
          subtitulo: bookData.subtitle || '',
          autores: (bookData.authors || []).map((a, idx) => ({
            nombreCompleto: a.name,
            esPrincipal: idx === 0,
            rol: 'Autor',
          })),
          editorial: bookData.publishers?.[0]?.name || '',
          anioPublicacion: this.parseYear(bookData.publish_date),
          edicion: '1ra Edición',
          idioma: 'Español',
          numeroPaginas: bookData.number_of_pages,
          descripcion: '',
          portadaUrl:
            bookData.cover?.large || bookData.cover?.medium || bookData.cover?.small || '',
          categoriaId: 7, // Default Tecnologia / Software
          formato: 'FISICO',
          extraidoDeApi: true,
        };

        return {
          data: mapped,
          source: 'OpenLibrary API',
          latencyMs,
        };
      }),
      catchError(() => {
        const latencyMs = Math.round(performance.now() - startTime);
        return of({
          data: null,
          source: 'GoogleBooks & OpenLibrary',
          latencyMs,
          error: 'Error de red o sin respuesta de los servidores de metadatos.',
        });
      }),
    );
  }

  private mapGoogleBooksData(
    info: NonNullable<GoogleBooksResponse['items']>[0]['volumeInfo'],
    cleanIsbn: string,
  ): LibroMetadatosDTO {
    const isbn10 = info.industryIdentifiers?.find((i) => i.type === 'ISBN_10')?.identifier;
    const isbn13 =
      info.industryIdentifiers?.find((i) => i.type === 'ISBN_13')?.identifier ||
      (cleanIsbn.length === 13 ? cleanIsbn : undefined);

    let portada =
      info.imageLinks?.large ||
      info.imageLinks?.medium ||
      info.imageLinks?.thumbnail ||
      info.imageLinks?.smallThumbnail ||
      '';

    if (portada.startsWith('http:')) {
      portada = portada.replace('http:', 'https:');
    }

    const year = this.parseYear(info.publishedDate);

    // Deducir categoría por palabras clave si vienen de la API
    let guessedCategory = 7; // Software / Ingeniería por defecto
    if (info.categories && info.categories.length > 0) {
      const catLower = info.categories.join(' ').toLowerCase();
      if (
        catLower.includes('computer') ||
        catLower.includes('technology') ||
        catLower.includes('programming')
      ) {
        guessedCategory = 7;
      } else if (catLower.includes('science') || catLower.includes('math')) {
        guessedCategory = 6;
      } else if (catLower.includes('history')) {
        guessedCategory = 10;
      } else if (catLower.includes('fiction') || catLower.includes('literature')) {
        guessedCategory = 9;
      }
    }

    const authors = (info.authors || []).map((name, idx) => ({
      nombreCompleto: name,
      esPrincipal: idx === 0,
      rol: 'Autor',
    }));

    if (authors.length === 0) {
      authors.push({
        nombreCompleto: 'Autor Desconocido / Varios',
        esPrincipal: true,
        rol: 'Autor',
      });
    }

    return {
      isbn: isbn13 || (cleanIsbn.length === 13 ? cleanIsbn : undefined),
      isbn10: isbn10 || (cleanIsbn.length === 10 ? cleanIsbn : undefined),
      titulo: info.title || '',
      subtitulo: info.subtitle || '',
      autores: authors,
      editorial: info.publisher || '',
      anioPublicacion: year,
      edicion: '1ra Edición',
      idioma: info.language === 'en' ? 'Inglés' : 'Español',
      numeroPaginas: info.pageCount || undefined,
      descripcion: info.description || '',
      portadaUrl: portada,
      categoriaId: guessedCategory,
      formato: 'FISICO',
      extraidoDeApi: true,
    };
  }

  private parseYear(dateStr?: string): number | undefined {
    if (!dateStr) return undefined;
    const match = dateStr.match(/\d{4}/);
    if (match) {
      const yr = parseInt(match[0], 10);
      if (yr > 1000 && yr <= new Date().getFullYear() + 1) {
        return yr;
      }
    }
    return undefined;
  }
}
