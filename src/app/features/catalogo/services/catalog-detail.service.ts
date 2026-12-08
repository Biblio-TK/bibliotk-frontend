import { Injectable, inject, signal } from '@angular/core';
import type { FichaDetalladaLibroDto } from '../../../core/api/models/ficha-detallada-libro-dto';
import { mensajeDeError } from '../../../core/services/api-error.util';
import { LibroRecomendado } from '../models/libro-catalogo';
import { CatalogoPublicoService } from './catalogo-publico.service';

/** Estado de la ficha pública de un libro (`/catalogo/libros/{id}`). Se provee por componente. */
@Injectable()
export class CatalogDetailService {
  private readonly catalogo = inject(CatalogoPublicoService);
  private peticion = 0;

  readonly ficha = signal<FichaDetalladaLibroDto | null>(null);
  readonly recomendaciones = signal<LibroRecomendado[]>([]);
  readonly cargando = signal(false);
  readonly noEncontrado = signal(false);
  readonly error = signal<string | null>(null);

  async cargar(libroId: string): Promise<void> {
    const id = libroId.trim();
    const peticion = ++this.peticion;
    this.ficha.set(null);
    this.recomendaciones.set([]);
    this.error.set(null);
    this.noEncontrado.set(false);

    if (!id) {
      this.noEncontrado.set(true);
      return;
    }

    this.cargando.set(true);
    try {
      const ficha = await this.catalogo.detalle(id);
      if (peticion !== this.peticion) return;
      this.ficha.set(ficha);
    } catch (error) {
      if (peticion !== this.peticion) return;
      const estado = (error as { status?: number } | null)?.status;
      // 400: el backend rechaza un id que no es UUID; para el usuario es un libro que no existe.
      if (estado === 404 || estado === 400) {
        this.noEncontrado.set(true);
      } else {
        this.error.set(mensajeDeError(error, 'No se pudo cargar la ficha del libro.'));
      }
      return;
    } finally {
      if (peticion === this.peticion) this.cargando.set(false);
    }

    try {
      const recomendaciones = await this.catalogo.recomendacionesLibro(id);
      if (peticion === this.peticion) this.recomendaciones.set(recomendaciones);
    } catch {
      // Las recomendaciones son opcionales: la ficha se muestra sin ellas.
    }
  }
}
