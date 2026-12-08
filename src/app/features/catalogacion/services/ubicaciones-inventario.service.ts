import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { getBookLocations } from '../../../core/api/fn/libros/get-book-locations';
import type { BookLocationsResponseDto } from '../../../core/api/models/book-locations-response-dto';
import type { PhysicalLocationItemDto } from '../../../core/api/models/physical-location-item-dto';
import { mensajeDeError } from '../../../core/services/api-error.util';
import type { UbicacionEjemplarDTO } from '../models/libro.model';

const CLAVE_RECIENTES = 'bibliotk_ubicaciones_recientes';
const MAX_RECIENTES = 6;

function textoLimpio(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

function listaDeTextos(valor: unknown): string[] {
  return Array.isArray(valor) ? valor.map(textoLimpio).filter((texto) => texto.length > 0) : [];
}

/** Normaliza una ubicación capturada (recorta espacios y omite el nivel vacío). */
export function normalizarUbicacion(ubicacion: UbicacionEjemplarDTO): UbicacionEjemplarDTO {
  const nivel = textoLimpio(ubicacion.nivelRepisa);
  return {
    pasillo: textoLimpio(ubicacion.pasillo),
    estante: textoLimpio(ubicacion.estante),
    ...(nivel ? { nivelRepisa: nivel } : {}),
  };
}

/** Clave estable para comparar ubicaciones sin distinguir mayúsculas. */
export function claveUbicacion(ubicacion: UbicacionEjemplarDTO): string {
  const u = normalizarUbicacion(ubicacion);
  return [u.pasillo, u.estante, u.nivelRepisa ?? ''].join('|').toLocaleLowerCase('es');
}

/** Texto corto para chips y resúmenes: «Pasillo A · Estante 2 · Nivel 1». */
export function etiquetaUbicacion(ubicacion: UbicacionEjemplarDTO): string {
  const u = normalizarUbicacion(ubicacion);
  return [u.pasillo, u.estante, u.nivelRepisa].filter(Boolean).join(' · ');
}

/**
 * Catálogo de ubicaciones físicas del inventario (`GET /libros/ubicaciones`) y
 * ubicaciones usadas recientemente en esta estación de catalogación.
 */
@Injectable({ providedIn: 'root' })
export class UbicacionesInventarioService {
  private readonly api = inject(Api);
  private peticion: Promise<void> | null = null;

  readonly catalogo = signal<BookLocationsResponseDto | null>(null);
  readonly cargando = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly recientes = signal<UbicacionEjemplarDTO[]>(this.leerRecientes());

  readonly pasillos = computed(() => this.catalogo()?.pasillos ?? []);
  readonly estantes = computed(() => this.catalogo()?.estantes ?? []);
  readonly niveles = computed(() => this.catalogo()?.niveles ?? []);

  /** Combinaciones existentes ordenadas por cantidad de ejemplares (más usadas primero). */
  readonly combinaciones = computed<PhysicalLocationItemDto[]>(() =>
    [...(this.catalogo()?.ubicaciones ?? [])].sort(
      (a, b) =>
        b.totalEjemplares - a.totalEjemplares ||
        etiquetaUbicacion(a).localeCompare(etiquetaUbicacion(b), 'es'),
    ),
  );

  /** Carga el catálogo una sola vez; `forzar` vuelve a consultarlo (p. ej. tras un alta). */
  cargar(forzar = false): Promise<void> {
    if (this.peticion && !forzar) {
      return this.peticion;
    }

    this.cargando.set(true);
    this.error.set(null);
    const peticion = this.api
      .invoke(getBookLocations)
      .then((respuesta) => {
        this.catalogo.set(this.normalizarCatalogo(respuesta));
      })
      .catch((error: unknown) => {
        this.error.set(
          mensajeDeError(error, 'No fue posible consultar las ubicaciones registradas.'),
        );
        if (this.peticion === peticion) {
          this.peticion = null;
        }
      })
      .finally(() => {
        this.cargando.set(false);
      });
    this.peticion = peticion;
    return peticion;
  }

  /** Estantes registrados para un pasillo; si el pasillo es nuevo, todos los estantes. */
  estantesDe(pasillo: string): string[] {
    const buscado = pasillo.trim().toLocaleLowerCase('es');
    const catalogo = this.catalogo();
    if (!catalogo || !buscado) {
      return this.estantes();
    }
    const clave = Object.keys(catalogo.estantesPorPasillo).find(
      (p) => p.toLocaleLowerCase('es') === buscado,
    );
    return clave ? catalogo.estantesPorPasillo[clave] : this.estantes();
  }

  /** Guarda las ubicaciones usadas en un alta para ofrecerlas como chips recientes. */
  registrarUso(ubicaciones: UbicacionEjemplarDTO[]): void {
    const nuevas = ubicaciones
      .map(normalizarUbicacion)
      .filter((u) => u.pasillo.length > 0 && u.estante.length > 0);
    if (nuevas.length === 0) {
      return;
    }

    const vistas = new Set<string>();
    const lista = [...nuevas, ...this.recientes()].filter((u) => {
      const clave = claveUbicacion(u);
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    });

    this.recientes.set(lista.slice(0, MAX_RECIENTES));
    try {
      localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(this.recientes()));
    } catch {
      // Sin almacenamiento local disponible: los recientes viven solo en memoria.
    }
  }

  private leerRecientes(): UbicacionEjemplarDTO[] {
    try {
      const crudo = localStorage.getItem(CLAVE_RECIENTES);
      if (!crudo) return [];
      const lista: unknown = JSON.parse(crudo);
      if (!Array.isArray(lista)) return [];
      return lista
        .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
        .map((item) =>
          normalizarUbicacion({
            pasillo: textoLimpio(item['pasillo']),
            estante: textoLimpio(item['estante']),
            nivelRepisa: textoLimpio(item['nivelRepisa']),
          }),
        )
        .filter((u) => u.pasillo.length > 0 && u.estante.length > 0)
        .slice(0, MAX_RECIENTES);
    } catch {
      return [];
    }
  }

  private normalizarCatalogo(respuesta: BookLocationsResponseDto | null): BookLocationsResponseDto {
    const estantesPorPasillo: Record<string, string[]> = {};
    const crudo: unknown = respuesta?.estantesPorPasillo;
    if (crudo && typeof crudo === 'object') {
      for (const [pasillo, estantes] of Object.entries(crudo)) {
        estantesPorPasillo[pasillo] = listaDeTextos(estantes);
      }
    }

    const ubicaciones = Array.isArray(respuesta?.ubicaciones)
      ? respuesta.ubicaciones
          .filter((u) => textoLimpio(u?.pasillo) && textoLimpio(u?.estante))
          .map((u) => ({
            pasillo: u.pasillo.trim(),
            estante: u.estante.trim(),
            nivelRepisa: textoLimpio(u.nivelRepisa) || null,
            totalEjemplares: Number(u.totalEjemplares) || 0,
          }))
      : [];

    return {
      pasillos: listaDeTextos(respuesta?.pasillos),
      estantes: listaDeTextos(respuesta?.estantes),
      niveles: listaDeTextos(respuesta?.niveles),
      estantesPorPasillo,
      ubicaciones,
    };
  }
}
