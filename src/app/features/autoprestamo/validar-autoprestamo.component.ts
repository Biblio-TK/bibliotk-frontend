import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { autorizarSolicitudAutoprestamo } from '../../core/api/fn/autoprestamo/autorizar-solicitud-autoprestamo';
import { cancelarSolicitudAutoprestamo } from '../../core/api/fn/autoprestamo/cancelar-solicitud-autoprestamo';
import { listarSolicitudesAutoprestamoPendientes } from '../../core/api/fn/autoprestamo/listar-solicitudes-autoprestamo-pendientes';
import type { SolicitudAutoprestamoDetalladaDto } from '../../core/api/models/solicitud-autoprestamo-detallada-dto';
import { mensajeDeError } from '../../core/services/api-error.util';
import { BarcodeScannerModalComponent } from '../catalogacion/components/barcode-scanner-modal/barcode-scanner-modal.component';
import { leerTicket } from './ticket-autoprestamo';

type EstadoFila = 'PENDIENTE' | 'COINCIDE' | 'SOBRA' | 'RETIRADO';
type Proceso = 'AUTORIZAR' | 'CANCELAR';

interface FilaValidacion {
  codigo: string;
  titulo: string;
  isbn: string | null;
  estado: EstadoFila;
  /** Ejemplar de la solicitud; `null` si el libro escaneado no forma parte de ella. */
  ejemplarId: string | null;
}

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
    texto: 'No incluido',
    clase:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800/70',
  },
  RETIRADO: {
    texto: 'Retirado',
    clase:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

/**
 * Validación en mostrador de las solicitudes de autopréstamo pendientes: compara los libros
 * físicos contra la solicitud y solo al autorizar la salida se crean los préstamos.
 */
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
  protected readonly solicitud = signal<SolicitudAutoprestamoDetalladaDto | null>(null);
  protected readonly filas = signal<FilaValidacion[]>([]);
  protected readonly procesando = signal<Proceso | null>(null);
  protected readonly camara = signal<'TICKET' | 'LIBRO' | null>(null);
  protected readonly pendientes = signal<SolicitudAutoprestamoDetalladaDto[]>([]);
  protected readonly mostrandoPendientes = signal<boolean>(false);
  protected readonly porCancelar = signal<boolean>(false);
  protected readonly motivoCancelacion = signal<string>('');

  protected readonly lector = computed(() => this.solicitud()?.lector ?? null);
  protected readonly folio = computed(() => this.solicitud()?.folio ?? null);
  protected readonly confirmados = computed(() =>
    this.filas().filter(
      (fila): fila is FilaValidacion & { ejemplarId: string } =>
        fila.estado === 'COINCIDE' && fila.ejemplarId !== null,
    ),
  );
  protected readonly salidaCorrecta = computed(
    () =>
      this.filas().length > 0 &&
      this.filas().every((fila) => fila.estado === 'COINCIDE' || fila.estado === 'RETIRADO') &&
      this.confirmados().length > 0,
  );

  protected etiqueta(estado: EstadoFila): { texto: string; clase: string } {
    return ETIQUETA[estado];
  }

  protected valorDe(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Carga la solicitud pendiente desde el QR, el folio `AP-…` o la matrícula del lector. */
  protected async cargar(texto = this.entrada()): Promise<void> {
    const limpio = texto.trim();
    if (!limpio || this.cargando()) {
      return;
    }

    this.error.set(null);
    this.avisoLibro.set(null);
    this.avisoExito.set(null);

    const folio = leerTicket(limpio);
    if (
      !folio &&
      (limpio.includes(':') || limpio.includes('/') || limpio.toUpperCase().startsWith('QR-'))
    ) {
      this.error.set('Ese código no es un ticket de autopréstamo de Biblio-TK.');
      return;
    }

    this.cargando.set(true);
    try {
      const respuesta = await this.api.invoke(
        listarSolicitudesAutoprestamoPendientes,
        folio ? { folio } : { matricula: limpio },
      );
      const encontradas = folio
        ? respuesta.items.filter((solicitud) => solicitud.folio.toUpperCase() === folio)
        : respuesta.items;

      if (encontradas.length === 0) {
        this.error.set(
          folio
            ? `No hay ninguna solicitud pendiente con el folio ${folio}. Pudo haberse autorizado, cancelado o expirado.`
            : 'No hay solicitudes de autopréstamo pendientes para esa matrícula.',
        );
        this.limpiar();
        return;
      }

      this.entrada.set('');
      if (encontradas.length === 1) {
        this.seleccionar(encontradas[0]);
      } else {
        this.limpiar();
        this.pendientes.set(encontradas);
        this.mostrandoPendientes.set(true);
      }
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error, 'No fue posible consultar la solicitud.'));
      this.limpiar();
    } finally {
      this.cargando.set(false);
    }
  }

  protected async consultarPendientes(): Promise<void> {
    if (this.cargandoPendientes()) {
      return;
    }

    this.cargandoPendientes.set(true);
    this.error.set(null);
    this.avisoExito.set(null);
    try {
      const respuesta = await this.api.invoke(listarSolicitudesAutoprestamoPendientes, {});
      this.pendientes.set(respuesta.items);
      this.mostrandoPendientes.set(true);
    } catch (error: unknown) {
      this.error.set(mensajeDeError(error, 'No fue posible consultar las solicitudes pendientes.'));
    } finally {
      this.cargandoPendientes.set(false);
    }
  }

  protected seleccionar(solicitud: SolicitudAutoprestamoDetalladaDto): void {
    this.error.set(null);
    this.avisoLibro.set(null);
    this.avisoExito.set(null);
    this.mostrandoPendientes.set(false);
    this.porCancelar.set(false);
    this.motivoCancelacion.set('');
    this.solicitud.set(solicitud);
    this.filas.set(
      solicitud.ejemplares.map((ejemplar) => ({
        codigo: ejemplar.codigoInventario,
        titulo: ejemplar.titulo,
        isbn: ejemplar.isbn,
        estado: 'PENDIENTE',
        ejemplarId: ejemplar.ejemplarId,
      })),
    );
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
      const isbnFila = normalizarIdentificador(candidata.isbn ?? '');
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
    if (fila?.estado === 'RETIRADO') {
      this.avisoLibro.set(`${fila.codigo} se retiró de la solicitud; no debe salir.`);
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
          titulo: 'Libro no incluido en la solicitud',
          isbn: null,
          estado: 'SOBRA',
          ejemplarId: null,
        },
      ]);
    }
  }

  protected confirmarFilaDirecta(fila: FilaValidacion): void {
    if (fila.estado !== 'PENDIENTE' || this.procesando()) {
      return;
    }
    this.avisoLibro.set(null);
    this.actualizar(fila.codigo, { estado: 'COINCIDE' });
  }

  /** Excluye el ejemplar de la autorización: no se presta ni se registra ninguna devolución. */
  protected retirar(fila: FilaValidacion): void {
    if (fila.ejemplarId === null || fila.estado === 'RETIRADO' || this.procesando()) {
      return;
    }
    this.actualizar(fila.codigo, { estado: 'RETIRADO' });
  }

  protected restaurar(fila: FilaValidacion): void {
    if (fila.estado !== 'RETIRADO' || this.procesando()) {
      return;
    }
    this.actualizar(fila.codigo, { estado: 'PENDIENTE' });
  }

  protected quitarSobrante(fila: FilaValidacion): void {
    this.filas.update((filas) => filas.filter((candidata) => candidata.codigo !== fila.codigo));
  }

  /** Autoriza la salida en backend: crea los préstamos de los ejemplares confirmados. */
  protected async autorizarSalida(): Promise<void> {
    const solicitud = this.solicitud();
    if (!solicitud || !this.salidaCorrecta() || this.procesando()) {
      return;
    }

    const confirmados = this.confirmados().map((fila) => fila.ejemplarId);
    const seRetiroAlguno = confirmados.length < solicitud.ejemplares.length;

    this.procesando.set('AUTORIZAR');
    this.error.set(null);
    try {
      const resultado = await this.api.invoke(autorizarSolicitudAutoprestamo, {
        id: solicitud.id,
        body: seRetiroAlguno ? { ejemplarIds: confirmados } : {},
      });
      const total = resultado.prestamos.length;
      const resumen = `Salida autorizada: ${total} ${total === 1 ? 'préstamo registrado' : 'préstamos registrados'} para ${solicitud.lector.nombreCompleto} (${solicitud.folio}).`;
      this.mensajes.add({ severity: 'success', summary: 'Salida autorizada', detail: resumen });
      this.limpiar();
      this.avisoExito.set(resumen);
    } catch (error: unknown) {
      this.avisar(mensajeDeError(error, 'No fue posible autorizar la salida.'));
    } finally {
      this.procesando.set(null);
    }
  }

  /** Rechaza la solicitud: no se genera ningún préstamo ni se altera el estado de los ejemplares. */
  protected async cancelarSolicitud(): Promise<void> {
    const solicitud = this.solicitud();
    if (!solicitud || this.procesando()) {
      return;
    }

    const motivo = this.motivoCancelacion().trim();
    this.procesando.set('CANCELAR');
    this.error.set(null);
    try {
      await this.api.invoke(cancelarSolicitudAutoprestamo, {
        id: solicitud.id,
        body: { motivo: motivo.length > 0 ? motivo : null },
      });
      const resumen = `Solicitud ${solicitud.folio} cancelada: no se registró ningún préstamo.`;
      this.mensajes.add({ severity: 'info', summary: 'Solicitud cancelada', detail: resumen });
      this.limpiar();
      this.avisoExito.set(resumen);
    } catch (error: unknown) {
      this.avisar(mensajeDeError(error, 'No fue posible cancelar la solicitud.'));
    } finally {
      this.procesando.set(null);
    }
  }

  protected limpiar(): void {
    this.solicitud.set(null);
    this.filas.set([]);
    this.avisoLibro.set(null);
    this.porCancelar.set(false);
    this.motivoCancelacion.set('');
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

  protected hora(iso: string): string {
    const valor = new Date(iso);
    return Number.isNaN(valor.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', { timeStyle: 'short' }).format(valor);
  }

  private actualizar(codigo: string, cambios: Partial<FilaValidacion>): void {
    this.filas.update((filas) =>
      filas.map((fila) => (fila.codigo === codigo ? { ...fila, ...cambios } : fila)),
    );
  }

  private avisar(detalle: string): void {
    this.error.set(detalle);
    this.mensajes.add({ severity: 'error', summary: 'No se pudo completar', detail: detalle });
  }
}

function normalizarIdentificador(valor: string): string {
  return valor.replace(/[-\s]/g, '').toUpperCase();
}
