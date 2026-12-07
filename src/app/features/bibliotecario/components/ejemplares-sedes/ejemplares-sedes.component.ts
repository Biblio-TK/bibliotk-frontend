import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { Api } from '../../../../core/api/api';
import { getBookCopiesAdmin } from '../../../../core/api/fn/libros/get-book-copies-admin';
import { getBooksInventory } from '../../../../core/api/fn/libros/get-books-inventory';
import { updateBookCopyStatus } from '../../../../core/api/fn/libros/update-book-copy-status';
import type { BookCopyDto } from '../../../../core/api/models/book-copy-dto';
import type { InventoryBookItemDto } from '../../../../core/api/models/inventory-book-item-dto';
import type { UpdateCopyStatusDto } from '../../../../core/api/models/update-copy-status-dto';
import { esCancelacionMfa, mensajeDeError } from '../../../../core/services/api-error.util';
import { BloquearCierreDialogoDirective } from '../../../../shared/directives/bloquear-cierre-dialogo.directive';
import { UbicacionesInventarioService } from '../../../catalogacion/services/ubicaciones-inventario.service';

export type EstadoEjemplarSede = BookCopyDto['estado'];
export type AgrupacionEjemplares = 'PASILLO' | 'ESTANTE' | 'PLANA';

export const VALOR_SIN_NIVEL = '__SIN_NIVEL__';

export interface EjemplarGlobalItem {
  id: string;
  libroId: string;
  titulo: string;
  autor: string;
  isbn: string | null;
  codigoInventario: string;
  signaturaTopografica: string;
  pasillo: string;
  estante: string;
  nivelRepisa: string | null;
  estado: EstadoEjemplarSede;
  observacionesCondicion: string | null;
}

export interface GrupoEjemplaresSede {
  clave: string;
  titulo: string;
  subtitulo: string;
  disponibles: number;
  enPrestamo: number;
  incidencias: number;
  ejemplares: EjemplarGlobalItem[];
}

export const ESTADOS_EJEMPLAR_SEDE: readonly {
  value: EstadoEjemplarSede;
  label: string;
  badgeClass: string;
}[] = [
  {
    value: 'DISPONIBLE',
    label: 'Disponible',
    badgeClass:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  {
    value: 'PRESTADO',
    label: 'Prestado',
    badgeClass:
      'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  },
  {
    value: 'SOLO_SALA',
    label: 'Solo sala',
    badgeClass:
      'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  },
  {
    value: 'EN_REPARACION',
    label: 'En reparación',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  },
  {
    value: 'EXTRAVIADO',
    label: 'Extraviado',
    badgeClass:
      'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  },
  {
    value: 'BAJA',
    label: 'Baja',
    badgeClass:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  },
];

const LOTE_COPIAS = 6;
const LIMITE_INVENTARIO = 100;

function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function ordenarUnicos(valores: Iterable<string>): string[] {
  const unicos = new Set<string>();
  for (const valor of valores) {
    const limpio = valor.trim();
    if (limpio) unicos.add(limpio);
  }
  return [...unicos].sort((a, b) => a.localeCompare(b, 'es'));
}

function validarObservacionEnIncidencia(control: AbstractControl): ValidationErrors | null {
  const estado = control.get('estado')?.value as EstadoEjemplarSede | undefined;
  const obs = String(control.get('observacionesCondicion')?.value ?? '').trim();
  if ((estado === 'BAJA' || estado === 'EN_REPARACION') && obs.length === 0) {
    return { observacionRequerida: true };
  }
  return null;
}

@Component({
  selector: 'app-ejemplares-sedes',
  standalone: true,
  imports: [ReactiveFormsModule, DialogModule, BloquearCierreDialogoDirective],
  templateUrl: './ejemplares-sedes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EjemplaresSedesComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly mensajes = inject(MessageService, { optional: true });
  private readonly ubicaciones = inject(UbicacionesInventarioService);

  readonly ejemplarActualizado = output<void>();

  protected readonly estadosCatalogo = ESTADOS_EJEMPLAR_SEDE;
  protected readonly valorSinNivel = VALOR_SIN_NIVEL;

  protected readonly ejemplares = signal<EjemplarGlobalItem[]>([]);
  protected readonly cargando = signal<boolean>(true);
  protected readonly errorCarga = signal<string | null>(null);

  protected readonly busqueda = signal<string>('');
  protected readonly pasilloSeleccionado = signal<string>('TODOS');
  protected readonly estanteSeleccionado = signal<string>('TODOS');
  protected readonly nivelSeleccionado = signal<string>('TODOS');
  protected readonly estadoSeleccionado = signal<'TODOS' | EstadoEjemplarSede>('TODOS');
  protected readonly agruparPor = signal<AgrupacionEjemplares>('PASILLO');

  protected readonly editandoEjemplar = signal<EjemplarGlobalItem | null>(null);
  protected readonly guardandoEdicion = signal<boolean>(false);
  protected readonly errorEdicion = signal<string | null>(null);

  protected readonly editForm = new FormGroup(
    {
      estado: new FormControl<EstadoEjemplarSede>('DISPONIBLE', { nonNullable: true }),
      pasillo: new FormControl<string>('', { nonNullable: true }),
      estante: new FormControl<string>('', { nonNullable: true }),
      nivelRepisa: new FormControl<string>('', { nonNullable: true }),
      signaturaTopografica: new FormControl<string>('', { nonNullable: true }),
      observacionesCondicion: new FormControl<string>('', { nonNullable: true }),
    },
    { validators: validarObservacionEnIncidencia },
  );

  /**
   * Combinaciones pasillo/estante/nivel para los filtros. Salen de `GET /libros/ubicaciones`
   * (una sola consulta) y se completan con las de los ejemplares ya cargados.
   */
  private readonly ubicacionesConocidas = computed(() => [
    ...this.ubicaciones.combinaciones().map((u) => ({
      pasillo: u.pasillo,
      estante: u.estante,
      nivelRepisa: u.nivelRepisa,
    })),
    ...this.ejemplares().map((item) => ({
      pasillo: item.pasillo,
      estante: item.estante,
      nivelRepisa: item.nivelRepisa,
    })),
  ]);

  protected readonly pasillosDisponibles = computed(() =>
    ordenarUnicos([
      ...this.ubicaciones.pasillos(),
      ...this.ubicacionesConocidas().map((u) => u.pasillo),
    ]),
  );

  protected readonly estantesDisponibles = computed(() => {
    const pasillo = this.pasilloSeleccionado();
    const base =
      pasillo === 'TODOS'
        ? this.ubicacionesConocidas()
        : this.ubicacionesConocidas().filter((u) => u.pasillo.trim() === pasillo);
    const delCatalogo =
      pasillo === 'TODOS'
        ? this.ubicaciones.estantes()
        : (this.ubicaciones.catalogo()?.estantesPorPasillo[pasillo] ?? []);
    return ordenarUnicos([...delCatalogo, ...base.map((u) => u.estante)]);
  });

  protected readonly nivelesDisponibles = computed(() => {
    const pasillo = this.pasilloSeleccionado();
    const estante = this.estanteSeleccionado();
    const base = this.ubicacionesConocidas().filter((item) => {
      if (pasillo !== 'TODOS' && item.pasillo.trim() !== pasillo) return false;
      if (estante !== 'TODOS' && item.estante.trim() !== estante) return false;
      return true;
    });

    const niveles = new Set<string>();
    let haySinNivel = false;
    for (const item of base) {
      const nivel = item.nivelRepisa?.trim() ?? '';
      if (nivel) {
        niveles.add(nivel);
      } else {
        haySinNivel = true;
      }
    }

    const opciones = [...niveles]
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((nivel) => ({ value: nivel, label: nivel }));
    if (haySinNivel) {
      opciones.push({ value: VALOR_SIN_NIVEL, label: 'Sin nivel' });
    }
    return opciones;
  });

  protected readonly ejemplaresFiltrados = computed(() => {
    const termino = normalizarTexto(this.busqueda());
    const pasillo = this.pasilloSeleccionado();
    const estante = this.estanteSeleccionado();
    const nivel = this.nivelSeleccionado();
    const estado = this.estadoSeleccionado();

    return this.ejemplares().filter((item) => {
      if (pasillo !== 'TODOS' && item.pasillo.trim() !== pasillo) return false;
      if (estante !== 'TODOS' && item.estante.trim() !== estante) return false;
      if (nivel === VALOR_SIN_NIVEL) {
        if ((item.nivelRepisa?.trim() ?? '') !== '') return false;
      } else if (nivel !== 'TODOS' && (item.nivelRepisa?.trim() ?? '') !== nivel) {
        return false;
      }
      if (estado !== 'TODOS' && item.estado !== estado) return false;

      if (termino) {
        const coincidencia =
          normalizarTexto(item.codigoInventario).includes(termino) ||
          normalizarTexto(item.titulo).includes(termino) ||
          normalizarTexto(item.autor).includes(termino) ||
          normalizarTexto(item.signaturaTopografica).includes(termino);
        if (!coincidencia) return false;
      }

      return true;
    });
  });

  protected readonly hayFiltrosActivos = computed(
    () =>
      this.busqueda().trim().length > 0 ||
      this.pasilloSeleccionado() !== 'TODOS' ||
      this.estanteSeleccionado() !== 'TODOS' ||
      this.nivelSeleccionado() !== 'TODOS' ||
      this.estadoSeleccionado() !== 'TODOS',
  );

  protected readonly resumen = computed(() => {
    const lista = this.ejemplaresFiltrados();
    let disponibles = 0;
    let soloSala = 0;
    let enPrestamo = 0;
    let enReparacion = 0;
    let bajas = 0;
    let extraviados = 0;
    const pasillos = new Set<string>();

    for (const item of lista) {
      if (item.pasillo.trim()) {
        pasillos.add(item.pasillo.trim());
      }
      switch (item.estado) {
        case 'DISPONIBLE':
          disponibles += 1;
          break;
        case 'SOLO_SALA':
          soloSala += 1;
          break;
        case 'PRESTADO':
          enPrestamo += 1;
          break;
        case 'EN_REPARACION':
          enReparacion += 1;
          break;
        case 'BAJA':
          bajas += 1;
          break;
        case 'EXTRAVIADO':
          extraviados += 1;
          break;
      }
    }

    return {
      total: lista.length,
      totalGlobal: this.ejemplares().length,
      pasillos: pasillos.size,
      disponibles,
      soloSala,
      enPrestamo,
      enReparacion,
      bajas,
      extraviados,
      incidencias: enReparacion + bajas + extraviados,
    };
  });

  protected readonly grupos = computed<GrupoEjemplaresSede[]>(() => {
    const lista = this.ejemplaresFiltrados();
    const modo = this.agruparPor();

    if (modo === 'PLANA') {
      return lista.length === 0
        ? []
        : [
            {
              clave: 'TODOS',
              titulo: 'Listado global de ejemplares',
              subtitulo: `${lista.length} ejemplares ordenados por ubicación`,
              disponibles: lista.filter((e) => e.estado === 'DISPONIBLE').length,
              enPrestamo: lista.filter((e) => e.estado === 'PRESTADO').length,
              incidencias: lista.filter(
                (e) =>
                  e.estado === 'EN_REPARACION' || e.estado === 'BAJA' || e.estado === 'EXTRAVIADO',
              ).length,
              ejemplares: lista,
            },
          ];
    }

    const mapa = new Map<string, EjemplarGlobalItem[]>();
    for (const item of lista) {
      const pasillo = item.pasillo.trim() || 'Sin pasillo';
      const estante = item.estante.trim() || 'Sin estante';
      const clave = modo === 'PASILLO' ? pasillo : `${pasillo} · ${estante}`;
      const bucket = mapa.get(clave);
      if (bucket) {
        bucket.push(item);
      } else {
        mapa.set(clave, [item]);
      }
    }

    return [...mapa.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([clave, items]) => {
        const estantesUnicos = new Set(items.map((e) => e.estante.trim()).filter(Boolean)).size;
        return {
          clave,
          titulo: clave,
          subtitulo:
            modo === 'PASILLO'
              ? `${estantesUnicos} ${estantesUnicos === 1 ? 'estante' : 'estantes'} · ${items.length} ${items.length === 1 ? 'ejemplar' : 'ejemplares'}`
              : `${items.length} ${items.length === 1 ? 'ejemplar' : 'ejemplares'}`,
          disponibles: items.filter((e) => e.estado === 'DISPONIBLE').length,
          enPrestamo: items.filter((e) => e.estado === 'PRESTADO').length,
          incidencias: items.filter(
            (e) => e.estado === 'EN_REPARACION' || e.estado === 'BAJA' || e.estado === 'EXTRAVIADO',
          ).length,
          ejemplares: items,
        };
      });
  });

  ngOnInit(): void {
    void this.cargarEjemplares();
  }

  protected async cargarEjemplares(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);

    // Catálogo de ubicaciones en una sola consulta: los filtros quedan listos sin
    // esperar a recorrer los ejemplares de cada título.
    void this.ubicaciones.cargar(true);

    try {
      const libros = (await this.obtenerTodosLosLibrosFisicos()).filter(
        (libro) => libro.totalCopies !== 0,
      );
      const items: EjemplarGlobalItem[] = [];
      let fallosCopias = 0;

      for (let i = 0; i < libros.length; i += LOTE_COPIAS) {
        const lote = libros.slice(i, i + LOTE_COPIAS);
        const resultados = await Promise.allSettled(
          lote.map((libro) => this.api.invoke(getBookCopiesAdmin, { id: libro.id })),
        );

        resultados.forEach((res, idx) => {
          const libro = lote[idx];
          if (res.status === 'rejected') {
            fallosCopias += 1;
            return;
          }
          const detalle = res.value;
          const copies = Array.isArray(detalle?.copies) ? detalle.copies : [];
          for (const copy of copies) {
            items.push({
              id: copy.id,
              libroId: libro.id,
              titulo: detalle.book?.titulo ?? libro.titulo,
              autor: detalle.book?.autor ?? libro.autor,
              isbn: detalle.book?.isbn ?? libro.isbn ?? null,
              codigoInventario: copy.codigoInventario,
              signaturaTopografica: copy.signaturaTopografica,
              pasillo: copy.pasillo,
              estante: copy.estante,
              nivelRepisa: copy.nivelRepisa,
              estado: copy.estado,
              observacionesCondicion: copy.observacionesCondicion,
            });
          }
        });
      }

      if (libros.length > 0 && fallosCopias === libros.length) {
        throw new Error('No fue posible consultar los ejemplares de los títulos registrados.');
      }

      items.sort((a, b) => this.compararEjemplares(a, b));
      this.ejemplares.set(items);
    } catch (error: unknown) {
      this.ejemplares.set([]);
      this.errorCarga.set(
        mensajeDeError(error, 'No fue posible cargar la vista global de ejemplares.'),
      );
    } finally {
      this.cargando.set(false);
    }
  }

  protected onBusqueda(event: Event): void {
    this.busqueda.set((event.target as HTMLInputElement).value);
  }

  protected onPasilloChange(event: Event): void {
    this.pasilloSeleccionado.set((event.target as HTMLSelectElement).value);
    this.estanteSeleccionado.set('TODOS');
    this.nivelSeleccionado.set('TODOS');
  }

  protected onEstanteChange(event: Event): void {
    this.estanteSeleccionado.set((event.target as HTMLSelectElement).value);
    this.nivelSeleccionado.set('TODOS');
  }

  protected onNivelChange(event: Event): void {
    this.nivelSeleccionado.set((event.target as HTMLSelectElement).value);
  }

  protected onEstadoChange(event: Event): void {
    this.estadoSeleccionado.set(
      (event.target as HTMLSelectElement).value as 'TODOS' | EstadoEjemplarSede,
    );
  }

  protected limpiarFiltros(): void {
    this.busqueda.set('');
    this.pasilloSeleccionado.set('TODOS');
    this.estanteSeleccionado.set('TODOS');
    this.nivelSeleccionado.set('TODOS');
    this.estadoSeleccionado.set('TODOS');
  }

  protected abrirEdicion(ejemplar: EjemplarGlobalItem): void {
    this.errorEdicion.set(null);
    this.editandoEjemplar.set(ejemplar);
    this.editForm.reset({
      estado: ejemplar.estado,
      pasillo: ejemplar.pasillo,
      estante: ejemplar.estante,
      nivelRepisa: ejemplar.nivelRepisa ?? '',
      signaturaTopografica: ejemplar.signaturaTopografica,
      observacionesCondicion: ejemplar.observacionesCondicion ?? '',
    });
  }

  protected cerrarEdicion(): void {
    if (!this.guardandoEdicion()) {
      this.editandoEjemplar.set(null);
      this.errorEdicion.set(null);
    }
  }

  protected requiereObservacion(): boolean {
    const estado = this.editForm.controls.estado.value;
    return estado === 'BAJA' || estado === 'EN_REPARACION';
  }

  protected async guardarEdicion(): Promise<void> {
    const actual = this.editandoEjemplar();
    if (!actual || this.guardandoEdicion()) {
      return;
    }

    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      this.errorEdicion.set(
        this.editForm.hasError('observacionRequerida')
          ? 'Las bajas y reparaciones requieren una observación que justifique el cambio.'
          : 'Revisa los datos de ubicación antes de guardar.',
      );
      return;
    }

    const val = this.editForm.getRawValue();
    const body: UpdateCopyStatusDto = {
      estado: val.estado,
      pasillo: val.pasillo.trim() || undefined,
      estante: val.estante.trim() || undefined,
      nivelRepisa: val.nivelRepisa.trim() || null,
      signaturaTopografica: val.signaturaTopografica.trim() || undefined,
      observacionesCondicion: val.observacionesCondicion.trim() || null,
    };

    this.guardandoEdicion.set(true);
    this.errorEdicion.set(null);

    try {
      const actualizado = await this.api.invoke(updateBookCopyStatus, {
        id: actual.id,
        body,
      });

      this.ejemplares.update((lista) =>
        lista
          .map((item) =>
            item.id === actual.id
              ? {
                  ...item,
                  estado: actualizado?.estado ?? val.estado,
                  pasillo: actualizado?.pasillo ?? (val.pasillo.trim() || item.pasillo),
                  estante: actualizado?.estante ?? (val.estante.trim() || item.estante),
                  nivelRepisa:
                    actualizado?.nivelRepisa !== undefined
                      ? actualizado.nivelRepisa
                      : val.nivelRepisa.trim() || null,
                  signaturaTopografica:
                    actualizado?.signaturaTopografica ??
                    (val.signaturaTopografica.trim() || item.signaturaTopografica),
                  observacionesCondicion:
                    actualizado?.observacionesCondicion !== undefined
                      ? actualizado.observacionesCondicion
                      : val.observacionesCondicion.trim() || null,
                }
              : item,
          )
          .sort((a, b) => this.compararEjemplares(a, b)),
      );

      this.editandoEjemplar.set(null);
      void this.ubicaciones.cargar(true);
      this.mensajes?.add({
        severity: 'success',
        summary: 'Ejemplar actualizado',
        detail: `${actual.codigoInventario} actualizado a ${this.etiquetaEstado(val.estado)}.`,
      });
      this.ejemplarActualizado.emit();
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      const detalle = mensajeDeError(error, 'No fue posible actualizar el ejemplar.');
      this.errorEdicion.set(detalle);
      this.mensajes?.add({
        severity: 'error',
        summary: 'Error al actualizar',
        detail: detalle,
      });
    } finally {
      this.guardandoEdicion.set(false);
    }
  }

  protected etiquetaEstado(estado: EstadoEjemplarSede): string {
    return ESTADOS_EJEMPLAR_SEDE.find((item) => item.value === estado)?.label ?? estado;
  }

  protected claseBadgeEstado(estado: EstadoEjemplarSede): string {
    return (
      ESTADOS_EJEMPLAR_SEDE.find((item) => item.value === estado)?.badgeClass ??
      'border-slate-200 bg-slate-100 text-slate-700'
    );
  }

  private async obtenerTodosLosLibrosFisicos(): Promise<InventoryBookItemDto[]> {
    const acumulados: InventoryBookItemDto[] = [];
    let page = 1;
    let totalPages: number;

    do {
      const resp = await this.api.invoke(getBooksInventory, {
        page,
        limit: LIMITE_INVENTARIO,
        formato: 'FISICO',
      });
      const data = Array.isArray(resp?.data) ? resp.data : [];
      acumulados.push(...data);
      totalPages = Math.max(1, resp?.meta?.totalPages ?? 1);
      page += 1;
    } while (page <= totalPages);

    return acumulados;
  }

  private compararEjemplares(a: EjemplarGlobalItem, b: EjemplarGlobalItem): number {
    return (
      a.pasillo.localeCompare(b.pasillo, 'es') ||
      a.estante.localeCompare(b.estante, 'es') ||
      (a.nivelRepisa ?? '').localeCompare(b.nivelRepisa ?? '', 'es') ||
      a.codigoInventario.localeCompare(b.codigoInventario, 'es')
    );
  }
}
