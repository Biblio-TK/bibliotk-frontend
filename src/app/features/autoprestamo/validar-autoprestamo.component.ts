import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { listarPrestamos } from '../../core/api/fn/prestamos/listar-prestamos';
import { obtenerPrestamoPorId } from '../../core/api/fn/prestamos/obtener-prestamo-por-id';
import { registrarDevolucionPorId } from '../../core/api/fn/prestamos/registrar-devolucion-por-id';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';
import { mensajeDeError } from '../../core/services/api-error.util';
import { BarcodeScannerModalComponent } from '../catalogacion/components/barcode-scanner-modal/barcode-scanner-modal.component';
import { folioDe, leerTicket } from './ticket-autoprestamo';

type EstadoFila = 'PENDIENTE' | 'COINCIDE' | 'SOBRA' | 'DEVUELTO';

interface FilaValidacion {
  codigo: string;
  titulo: string;
  isbn: string | null;
  estado: EstadoFila;
  prestamo: PrestamoDetalladoDto | null;
}

export interface GrupoPendienteAutoprestamo {
  folio: string;
  lectorNombre: string;
  matricula: string;
  prestamos: PrestamoDetalladoDto[];
}

const CLAVE_SALIDAS_VALIDADAS = 'bibliotk_salidas_autoprestamo_validadas_v1';
const PATRON_FOLIO_AP = /^AP-([0-9A-F]{4,8})$/i;

const ETIQUETA: Record<EstadoFila, { texto: string; clase: string }> = {
  PENDIENTE: {
    texto: 'Pendiente',
    clase:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800/70',
  },
  COINCIDE: {
    texto: 'Coincide',
    clase:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800/70',
  },
  SOBRA: {
    texto: 'No registrado',
    clase:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800/70',
  },
  DEVUELTO: {
    texto: 'Devuelto',
    clase:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

/** Validación en la salida: compara los libros físicos contra el ticket de autopréstamo. */
@Component({
  selector: 'app-validar-autoprestamo',
  standalone: true,
  imports: [BarcodeScannerModalComponent],
  templateUrl: './validar-autoprestamo.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ValidarAutoprestamoComponent {
  private readonly api = inject(Api);
  private readonly mensajes = inject(MessageService);

  protected readonly entrada = signal<string>('');
  protected readonly codigoLibro = signal<string>('');
  protected readonly cargando = signal<boolean>(false);
  protected readonly cargandoPendientes = signal<boolean>(false);
  protected readonly error = signal<string | null>(null);
  protected readonly avisoLibro = signal<string | null>(null);
  protected readonly avisoExito = signal<string | null>(null);
  protected readonly filas = signal<FilaValidacion[]>([]);
  protected readonly folio = signal<string | null>(null);
  protected readonly yaValidadoPreviamente = signal<boolean>(false);
  protected readonly procesando = signal<string | null>(null);
  protected readonly camara = signal<'TICKET' | 'LIBRO' | null>(null);
  protected readonly porDevolver = signal<string | null>(null);
  protected readonly pendientesHoy = signal<GrupoPendienteAutoprestamo[]>([]);
  protected readonly mostrandoPendientes = signal<boolean>(false);

  protected readonly lector = computed(
    () => this.filas().find((fila) => fila.prestamo)?.prestamo?.lector ?? null,
  );
  protected readonly salidaCorrecta = computed(
    () =>
      this.filas().length > 0 &&
      this.filas().every((fila) => fila.estado === 'COINCIDE' || fila.estado === 'DEVUELTO') &&
      this.filas().some((fila) => fila.estado === 'COINCIDE'),
  );

  /** Solo un código de ejemplar identifica el libro exacto que lleva el alumno. */
  protected esCodigoEjemplar(codigo: string): boolean {
    return /^BTK-/i.test(codigo);
  }

  protected etiqueta(estado: EstadoFila): { texto: string; clase: string } {
    return ETIQUETA[estado];
  }

  protected valorDe(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async cargar(texto = this.entrada()): Promise<void> {
    const limpio = texto.trim();
    if (!limpio || this.cargando()) {
      return;
    }

    this.error.set(null);
    this.avisoLibro.set(null);
    this.avisoExito.set(null);
    this.yaValidadoPreviamente.set(false);

    const ids = leerTicket(limpio);
    const matchFolio = PATRON_FOLIO_AP.exec(limpio);

    if (
      !ids &&
      !matchFolio &&
      (limpio.includes(':') || limpio.includes('/') || limpio.toUpperCase().startsWith('QR-'))
    ) {
      this.error.set('Ese código no es un ticket de autopréstamo de Biblio-TK.');
      return;
    }

    this.cargando.set(true);
    try {
      const validados = this.leerIdsValidados();
      let prestamos: PrestamoDetalladoDto[] = [];

      if (ids) {
        prestamos = await this.porTicket(ids);
      } else if (matchFolio?.[1]) {
        prestamos = await this.porFolio(matchFolio[1]);
      } else {
        const todosHoy = await this.porMatricula(limpio);
        const sinValidar = todosHoy.filter((p) => !validados.has(p.id));
        if (todosHoy.length > 0 && sinValidar.length === 0) {
          this.error.set('Los autopréstamos de hoy para esa matrícula ya fueron validados.');
          this.limpiar();
          return;
        }
        prestamos = sinValidar;
      }

      if (prestamos.length === 0) {
        this.error.set(
          matchFolio
            ? `No se encontró ningún autopréstamo activo con el folio ${limpio.toUpperCase()}.`
            : 'No hay autopréstamos activos de hoy para esa matrícula.',
        );
        this.limpiar();
        return;
      }

      const todosYaValidados = prestamos.every((p) => validados.has(p.id));
      this.yaValidadoPreviamente.set(todosYaValidados);
      this.mostrandoPendientes.set(false);
      this.aplicarPrestamosATicket(prestamos, validados);
      this.entrada.set('');
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error, 'No fue posible cargar el ticket.'));
      this.limpiar();
    } finally {
      this.cargando.set(false);
    }
  }

  protected async consultarPendientesHoy(): Promise<void> {
    if (this.cargandoPendientes()) return;

    this.cargandoPendientes.set(true);
    this.error.set(null);
    this.avisoExito.set(null);
    try {
      const respuesta = await this.api.invoke(listarPrestamos, {
        page: 1,
        limit: 50,
        estado: 'ACTIVO',
      });
      const hoy = new Date().toDateString();
      const validados = this.leerIdsValidados();
      const sinSalida = respuesta.items.filter(
        (p) =>
          p.bibliotecarioSalidaId === null &&
          !validados.has(p.id) &&
          new Date(p.fechaPrestamo).toDateString() === hoy,
      );

      const porLector = new Map<string, PrestamoDetalladoDto[]>();
      for (const p of sinSalida) {
        const clave = p.lector.id;
        const lista = porLector.get(clave) ?? [];
        lista.push(p);
        porLector.set(clave, lista);
      }

      const grupos: GrupoPendienteAutoprestamo[] = [];
      for (const lista of porLector.values()) {
        grupos.push({
          folio: folioDe(lista.map((p) => p.id)),
          lectorNombre: lista[0].lector.nombreCompleto,
          matricula: lista[0].lector.matriculaOIdentificador,
          prestamos: lista,
        });
      }

      this.pendientesHoy.set(grupos);
      this.mostrandoPendientes.set(true);
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error, 'No fue posible consultar los tickets pendientes.'));
    } finally {
      this.cargandoPendientes.set(false);
    }
  }

  protected seleccionarGrupoPendiente(grupo: GrupoPendienteAutoprestamo): void {
    this.error.set(null);
    this.avisoLibro.set(null);
    this.avisoExito.set(null);
    this.yaValidadoPreviamente.set(false);
    this.mostrandoPendientes.set(false);
    this.aplicarPrestamosATicket(grupo.prestamos, this.leerIdsValidados());
  }

  protected escanearLibro(texto = this.codigoLibro()): void {
    const codigo = texto.trim().toUpperCase();
    if (!codigo || this.filas().length === 0) {
      return;
    }

    const normalizado = normalizarIdentificador(codigo);
    this.codigoLibro.set('');

    const fila = this.filas().find((candidata) => {
      const codigoFila = candidata.codigo.toUpperCase();
      const isbnFila = normalizarIdentificador(candidata.prestamo?.ejemplar.isbn ?? '');
      return (
        codigoFila === codigo ||
        normalizarIdentificador(codigoFila) === normalizado ||
        (candidata.estado === 'PENDIENTE' && isbnFila.length > 0 && isbnFila === normalizado)
      );
    });

    if (fila?.estado === 'COINCIDE' || fila?.estado === 'SOBRA') {
      this.avisoLibro.set(`${fila.codigo} ya se validó.`);
      return;
    }
    if (fila?.estado === 'DEVUELTO') {
      this.avisoLibro.set(`${fila.codigo} ya se devolvió; no debe salir.`);
      return;
    }

    this.avisoLibro.set(null);
    if (fila) {
      this.actualizar(fila.codigo, { estado: 'COINCIDE' });
    } else {
      this.filas.update((filas) => [
        ...filas,
        {
          codigo,
          titulo: 'Libro no incluido en el ticket',
          isbn: null,
          estado: 'SOBRA',
          prestamo: null,
        },
      ]);
    }
  }

  protected confirmarFilaDirecta(fila: FilaValidacion): void {
    if (fila.estado !== 'PENDIENTE' || this.procesando()) {
      return;
    }
    this.avisoLibro.set(null);
    this.porDevolver.set(null);
    this.actualizar(fila.codigo, { estado: 'COINCIDE' });
  }

  protected autorizarSalida(): void {
    if (!this.salidaCorrecta()) {
      return;
    }

    const idsConfirmados = this.filas()
      .filter((f) => f.estado === 'COINCIDE' && f.prestamo)
      .map((f) => f.prestamo!.id);

    this.guardarIdsValidados(idsConfirmados);

    const folioActual = this.folio() ?? '';
    const nombreLector = this.lector()?.nombreCompleto ?? 'el alumno';
    const resumen = `Salida autorizada: ${idsConfirmados.length} ejemplar(es) verificados para ${nombreLector} (${folioActual}).`;

    this.mensajes.add({
      severity: 'success',
      summary: 'Salida autorizada',
      detail: resumen,
    });

    this.limpiar();
    this.avisoExito.set(resumen);
  }

  protected async registrarSobrante(fila: FilaValidacion): Promise<void> {
    const lector = this.lector();
    if (!lector || this.procesando() || !this.esCodigoEjemplar(fila.codigo)) {
      return;
    }

    this.procesando.set(fila.codigo);
    try {
      const prestamo = await this.api.invoke(registrarPrestamo, {
        body: {
          identificadorUsuario: lector.matriculaOIdentificador,
          identificadorEjemplar: fila.codigo,
        },
      });
      this.actualizar(fila.codigo, {
        estado: 'COINCIDE',
        prestamo,
        titulo: prestamo.ejemplar.titulo,
        isbn: prestamo.ejemplar.isbn,
      });
      this.mensajes.add({
        severity: 'success',
        summary: 'Préstamo registrado',
        detail: `${prestamo.ejemplar.titulo} quedó prestado a ${lector.nombreCompleto}.`,
      });
    } catch (error: unknown) {
      this.avisar(mensajeDeError(error, 'No fue posible registrar el préstamo.'));
    } finally {
      this.procesando.set(null);
    }
  }

  protected async devolver(fila: FilaValidacion): Promise<void> {
    if (!fila.prestamo || this.procesando()) {
      return;
    }

    this.procesando.set(fila.codigo);
    try {
      await this.api.invoke(registrarDevolucionPorId, {
        id: fila.prestamo.id,
        body: {
          devueltoConDanos: false,
          notasDevolucion: 'No retirado: devuelto en la validación de salida del autopréstamo.',
        },
      });
      this.porDevolver.set(null);
      this.actualizar(fila.codigo, { estado: 'DEVUELTO' });
    } catch (error: unknown) {
      this.avisar(mensajeDeError(error, 'No fue posible registrar la devolución.'));
    } finally {
      this.procesando.set(null);
    }
  }

  protected quitarSobrante(fila: FilaValidacion): void {
    this.filas.update((filas) => filas.filter((candidata) => candidata.codigo !== fila.codigo));
  }

  protected limpiar(): void {
    this.filas.set([]);
    this.folio.set(null);
    this.avisoLibro.set(null);
    this.yaValidadoPreviamente.set(false);
    this.porDevolver.set(null);
  }

  protected alEscanear(texto: string): void {
    const destino = this.camara();
    this.camara.set(null);
    if (destino === 'TICKET') {
      void this.cargar(texto);
    } else {
      this.escanearLibro(texto);
    }
  }

  private aplicarPrestamosATicket(
    prestamos: PrestamoDetalladoDto[],
    validados: ReadonlySet<string>,
  ): void {
    this.folio.set(folioDe(prestamos.map((p) => p.id)));
    this.filas.set(
      prestamos.map((prestamo) => ({
        codigo: prestamo.ejemplar.codigoInventario,
        titulo: prestamo.ejemplar.titulo,
        isbn: prestamo.ejemplar.isbn,
        estado:
          prestamo.estado === 'DEVUELTO'
            ? 'DEVUELTO'
            : validados.has(prestamo.id)
              ? 'COINCIDE'
              : 'PENDIENTE',
        prestamo,
      })),
    );
  }

  private porTicket(ids: string[]): Promise<PrestamoDetalladoDto[]> {
    return Promise.all(ids.map((id) => this.api.invoke(obtenerPrestamoPorId, { id })));
  }

  private async porFolio(prefijoHex: string): Promise<PrestamoDetalladoDto[]> {
    const prefijo = prefijoHex.toUpperCase();
    const respuesta = await this.api.invoke(listarPrestamos, {
      page: 1,
      limit: 50,
      estado: 'ACTIVO',
    });
    const coincidente = respuesta.items.find(
      (p) => p.bibliotecarioSalidaId === null && p.id.toUpperCase().startsWith(prefijo),
    );
    if (!coincidente) {
      return [];
    }
    const diaPrestamo = new Date(coincidente.fechaPrestamo).toDateString();
    return respuesta.items.filter(
      (p) =>
        p.bibliotecarioSalidaId === null &&
        p.lector.id === coincidente.lector.id &&
        new Date(p.fechaPrestamo).toDateString() === diaPrestamo,
    );
  }

  private async porMatricula(matricula: string): Promise<PrestamoDetalladoDto[]> {
    const respuesta = await this.api.invoke(listarPrestamos, {
      page: 1,
      limit: 50,
      estado: 'ACTIVO',
      search: matricula,
    });
    const hoy = new Date().toDateString();
    return respuesta.items.filter(
      (prestamo) =>
        prestamo.bibliotecarioSalidaId === null &&
        prestamo.lector.matriculaOIdentificador.toUpperCase() === matricula.toUpperCase() &&
        new Date(prestamo.fechaPrestamo).toDateString() === hoy,
    );
  }

  private leerIdsValidados(): Set<string> {
    try {
      if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
        return new Set();
      }
      const crudo = localStorage.getItem(CLAVE_SALIDAS_VALIDADAS);
      if (!crudo) return new Set();
      const parsed: unknown = JSON.parse(crudo);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((item): item is string => typeof item === 'string'));
      }
      return new Set();
    } catch {
      return new Set();
    }
  }

  private guardarIdsValidados(ids: readonly string[]): void {
    try {
      if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') {
        return;
      }
      const actual = this.leerIdsValidados();
      for (const id of ids) {
        actual.add(id);
      }
      localStorage.setItem(CLAVE_SALIDAS_VALIDADAS, JSON.stringify([...actual]));
    } catch {
      // Almacenamiento local opcional
    }
  }

  private actualizar(codigo: string, cambios: Partial<FilaValidacion>): void {
    this.filas.update((filas) =>
      filas.map((fila) => (fila.codigo === codigo ? { ...fila, ...cambios } : fila)),
    );
  }

  private avisar(detalle: string): void {
    this.mensajes.add({ severity: 'error', summary: 'No se pudo completar', detail: detalle });
  }
}

function normalizarIdentificador(valor: string): string {
  return valor.replace(/[-\s]/g, '').toUpperCase();
}
