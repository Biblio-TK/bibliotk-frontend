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
  estado: EstadoFila;
  prestamo: PrestamoDetalladoDto | null;
}

const ETIQUETA: Record<EstadoFila, { texto: string; clase: string }> = {
  PENDIENTE: { texto: 'Pendiente', clase: 'bg-amber-50 text-amber-800 border-amber-200' },
  COINCIDE: { texto: 'Coincide', clase: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  SOBRA: { texto: 'No registrado', clase: 'bg-rose-50 text-rose-700 border-rose-200' },
  DEVUELTO: { texto: 'Devuelto', clase: 'bg-slate-100 text-slate-600 border-slate-200' },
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
  protected readonly error = signal<string | null>(null);
  protected readonly avisoLibro = signal<string | null>(null);
  protected readonly filas = signal<FilaValidacion[]>([]);
  protected readonly folio = signal<string | null>(null);
  protected readonly procesando = signal<string | null>(null);
  protected readonly camara = signal<'TICKET' | 'LIBRO' | null>(null);
  protected readonly porDevolver = signal<string | null>(null);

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
    const ids = leerTicket(limpio);
    if (!ids && (limpio.includes(':') || limpio.includes('/') || limpio.startsWith('QR-'))) {
      this.error.set('Ese código no es un ticket de autopréstamo de Biblio-TK.');
      return;
    }

    this.cargando.set(true);
    try {
      const prestamos = ids ? await this.porTicket(ids) : await this.porMatricula(limpio);
      if (prestamos.length === 0) {
        this.error.set('No hay autopréstamos activos de hoy para esa matrícula.');
        this.limpiar();
        return;
      }
      this.folio.set(folioDe(prestamos.map((p) => p.id)));
      this.filas.set(
        prestamos.map((prestamo) => ({
          codigo: prestamo.ejemplar.codigoInventario,
          titulo: prestamo.ejemplar.titulo,
          estado: prestamo.estado === 'DEVUELTO' ? 'DEVUELTO' : 'PENDIENTE',
          prestamo,
        })),
      );
      this.entrada.set('');
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error, 'No fue posible cargar el ticket.'));
      this.limpiar();
    } finally {
      this.cargando.set(false);
    }
  }

  protected escanearLibro(texto = this.codigoLibro()): void {
    const codigo = texto.trim().toUpperCase();
    if (!codigo || this.filas().length === 0) {
      return;
    }

    this.codigoLibro.set('');
    const fila = this.filas().find(
      (candidata) =>
        candidata.codigo.toUpperCase() === codigo ||
        (candidata.estado === 'PENDIENTE' && candidata.prestamo?.ejemplar.isbn === codigo),
    );
    if (fila?.estado === 'COINCIDE' || fila?.estado === 'SOBRA') {
      this.avisoLibro.set(`${codigo} ya se escaneó.`);
      return;
    }
    if (fila?.estado === 'DEVUELTO') {
      this.avisoLibro.set(`${codigo} ya se devolvió; no debe salir.`);
      return;
    }

    this.avisoLibro.set(null);
    if (fila) {
      this.actualizar(fila.codigo, { estado: 'COINCIDE' });
    } else {
      this.filas.update((filas) => [
        ...filas,
        { codigo, titulo: 'Libro no incluido en el ticket', estado: 'SOBRA', prestamo: null },
      ]);
    }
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

  private porTicket(ids: string[]): Promise<PrestamoDetalladoDto[]> {
    return Promise.all(ids.map((id) => this.api.invoke(obtenerPrestamoPorId, { id })));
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

  private actualizar(codigo: string, cambios: Partial<FilaValidacion>): void {
    this.filas.update((filas) =>
      filas.map((fila) => (fila.codigo === codigo ? { ...fila, ...cambios } : fila)),
    );
  }

  private avisar(detalle: string): void {
    this.mensajes.add({ severity: 'error', summary: 'No se pudo completar', detail: detalle });
  }
}
