import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { condonarMulta } from '../../../core/api/fn/multas/condonar-multa';
import { listarMultas } from '../../../core/api/fn/multas/listar-multas';
import { pagarMultaEfectivo } from '../../../core/api/fn/multas/pagar-multa-efectivo';
import { registrarSancionMaterial } from '../../../core/api/fn/multas/registrar-sancion-material';
import { sincronizarRetrasosMultas } from '../../../core/api/fn/multas/sincronizar-retrasos-multas';
import { listarPrestamos } from '../../../core/api/fn/prestamos/listar-prestamos';
import type { CrearMultaMaterialDto } from '../../../core/api/models/crear-multa-material-dto';
import type { MetadatosPaginacionMultasDto } from '../../../core/api/models/metadatos-paginacion-multas-dto';
import type { MultaDetalladaDto } from '../../../core/api/models/multa-detallada-dto';
import type { PrestamoDetalladoDto } from '../../../core/api/models/prestamo-detallado-dto';
import type { ResultadoSincronizacionRetrasosDto } from '../../../core/api/models/resultado-sincronizacion-retrasos-dto';
import { esCancelacionMfa, mensajeDeError } from '../../../core/services/api-error.util';

export type VistaMultas = 'PADRON' | 'HISTORIAL';
export type MotivoMulta = MultaDetalladaDto['motivo'];
export type EstadoHistorial = 'PAGADA_EFECTIVO' | 'CONDONADA';
type EstadoMulta = MultaDetalladaDto['estado'];

export interface ResumenMultas {
  totalPendiente: number;
  usuariosConSaldo: number;
  pendientes: number;
  recaudadoMes: number;
  pagosMes: number;
}

export const POR_PAGINA = 10;
const LOTE_RESUMEN = 100;
export const MIN_JUSTIFICACION = 10;
export const MENSAJE_MULTA_PREVIA =
  'Este préstamo ya fue devuelto y tuvo una multa; no se puede registrar otra.';

/** Gestión administrativa de multas (RF-14 a RF-16, RNF-05). */
@Injectable({ providedIn: 'root' })
export class GestionMultasService {
  private readonly api = inject(Api);

  readonly vista = signal<VistaMultas>('PADRON');
  readonly motivo = signal<MotivoMulta | null>(null);
  readonly estadoHistorial = signal<EstadoHistorial>('PAGADA_EFECTIVO');
  readonly busqueda = signal<string>('');
  readonly pagina = signal<number>(1);

  readonly items = signal<MultaDetalladaDto[]>([]);
  readonly meta = signal<MetadatosPaginacionMultasDto | null>(null);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly procesandoId = signal<string | null>(null);
  readonly resumen = signal<ResumenMultas | null>(null);

  private solicitud = 0;
  private solicitudResumen = 0;

  async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.loading.set(true);
    this.error.set(null);

    try {
      const respuesta = await this.api.invoke(listarMultas, {
        page: this.pagina(),
        limit: POR_PAGINA,
        estado: this.vista() === 'PADRON' ? 'PENDIENTE' : this.estadoHistorial(),
        motivo: this.motivo() ?? undefined,
        busqueda: this.busqueda().trim() || undefined,
      });
      if (solicitud !== this.solicitud) {
        return;
      }
      const ultima = Math.max(1, respuesta.meta.totalPages);
      if (respuesta.items.length === 0 && this.pagina() > ultima) {
        this.pagina.set(ultima);
        await this.cargar();
        return;
      }
      this.items.set(respuesta.items);
      this.meta.set(respuesta.meta);
    } catch (error: unknown) {
      if (solicitud === this.solicitud) {
        this.error.set(mensajeDeError(error, 'No fue posible cargar las multas.'));
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.loading.set(false);
      }
    }
  }

  async cargarResumen(): Promise<void> {
    const solicitud = ++this.solicitudResumen;
    try {
      const [pendientes, pagadas] = await Promise.all([
        this.todas({ estado: 'PENDIENTE' }),
        this.todas({ estado: 'PAGADA_EFECTIVO' }),
      ]);
      if (solicitud !== this.solicitudResumen) {
        return;
      }
      const delMes = pagadas.filter((multa) => esDelMesActual(multa.fechaResolucion));

      this.resumen.set({
        totalPendiente: sumar(pendientes),
        usuariosConSaldo: new Set(pendientes.map((multa) => multa.usuarioId)).size,
        pendientes: pendientes.length,
        recaudadoMes: sumar(delMes),
        pagosMes: delMes.length,
      });
    } catch {
      if (solicitud === this.solicitudResumen) {
        this.resumen.set(null);
      }
    }
  }

  pagar(id: string, folio = ''): Promise<void> {
    const folioLimpio = folio.trim();
    return this.ejecutar(id, () =>
      this.api.invoke(pagarMultaEfectivo, {
        id,
        body: folioLimpio ? { folioReciboEfectivo: folioLimpio } : {},
      }),
    );
  }

  async condonar(id: string, justificacion: string): Promise<void> {
    const texto = justificacion.trim();
    if (texto.length < MIN_JUSTIFICACION) {
      throw new Error(`La justificación debe tener al menos ${MIN_JUSTIFICACION} caracteres.`);
    }

    return this.ejecutar(id, () =>
      this.api.invoke(condonarMulta, { id, body: { justificacionCondonacion: texto } }),
    );
  }

  /**
   * Multas previas de un préstamo devuelto. Un préstamo devuelto solo admite una
   * sanción si nunca tuvo multa; los préstamos activos o vencidos no se limitan.
   */
  async multasPreviasDevuelto(prestamo: PrestamoDetalladoDto): Promise<MultaDetalladaDto[]> {
    if (prestamo.estado !== 'DEVUELTO') {
      return [];
    }

    const multas = await this.todas({ usuarioId: prestamo.lector.id });
    return multas.filter((multa) => multa.prestamoId === prestamo.id);
  }

  async sancionar(dto: CrearMultaMaterialDto, prestamo: PrestamoDetalladoDto): Promise<void> {
    const previas = await this.multasPreviasDevuelto(prestamo);
    if (previas.length > 0) {
      throw new Error(MENSAJE_MULTA_PREVIA);
    }

    return this.ejecutar(dto.prestamoId, () =>
      this.api.invoke(registrarSancionMaterial, { body: dto }),
    );
  }

  async sincronizarRetrasos(): Promise<ResultadoSincronizacionRetrasosDto> {
    try {
      return await this.api.invoke(sincronizarRetrasosMultas, {});
    } catch (error: unknown) {
      throw new Error(mensajeDeError(error, 'No fue posible sincronizar los retrasos.'), {
        cause: error,
      });
    } finally {
      await this.recargar();
    }
  }

  async buscarPrestamos(termino: string): Promise<PrestamoDetalladoDto[]> {
    const respuesta = await this.api.invoke(listarPrestamos, {
      page: 1,
      limit: POR_PAGINA,
      search: termino.trim() || undefined,
    });
    // La API puede repetir un préstamo (una fila por autor del libro).
    return [...new Map(respuesta.items.map((prestamo) => [prestamo.id, prestamo])).values()];
  }

  private async ejecutar(id: string, accion: () => Promise<unknown>): Promise<void> {
    if (this.procesandoId()) {
      return;
    }

    this.procesandoId.set(id);
    try {
      await accion();
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        throw error;
      }
      throw new Error(mensajeDeError(error, 'No fue posible completar la operación.'), {
        cause: error,
      });
    } finally {
      await this.recargar();
      this.procesandoId.set(null);
    }
  }

  private async recargar(): Promise<void> {
    await Promise.all([this.cargar(), this.cargarResumen()]);
  }

  private async todas(
    filtro: { estado: EstadoMulta } | { usuarioId: string },
  ): Promise<MultaDetalladaDto[]> {
    const porId = new Map<string, MultaDetalladaDto>();
    let page = 1;
    let totalPages: number;

    do {
      const respuesta = await this.api.invoke(listarMultas, {
        page,
        limit: LOTE_RESUMEN,
        ...filtro,
      });
      for (const multa of respuesta.items) {
        porId.set(multa.id, multa);
      }
      totalPages = respuesta.meta.totalPages;
      page += 1;
    } while (page <= totalPages);

    // El backend pagina por fecha de creación sin desempate: se descartan repetidas.
    return [...porId.values()];
  }
}

function sumar(multas: MultaDetalladaDto[]): number {
  return Math.round(multas.reduce((total, multa) => total + Number(multa.monto), 0) * 100) / 100;
}

function esDelMesActual(fechaIso: string | null): boolean {
  if (!fechaIso) {
    return false;
  }

  const fecha = new Date(fechaIso);
  const ahora = new Date();
  return fecha.getFullYear() === ahora.getFullYear() && fecha.getMonth() === ahora.getMonth();
}
