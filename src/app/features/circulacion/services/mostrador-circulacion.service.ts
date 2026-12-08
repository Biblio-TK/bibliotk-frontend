import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { getBooksInventory } from '../../../core/api/fn/libros/get-books-inventory';
import { updateBookCopyStatus } from '../../../core/api/fn/libros/update-book-copy-status';
import { listarPrestamos } from '../../../core/api/fn/prestamos/listar-prestamos';
import { obtenerKpisCirculacion } from '../../../core/api/fn/prestamos/obtener-kpis-circulacion';
import { obtenerPrestamoPorId } from '../../../core/api/fn/prestamos/obtener-prestamo-por-id';
import { registrarDevolucionPorId } from '../../../core/api/fn/prestamos/registrar-devolucion-por-id';
import { registrarPrestamo } from '../../../core/api/fn/prestamos/registrar-prestamo';
import { renovarPrestamo } from '../../../core/api/fn/prestamos/renovar-prestamo';
import { actualizarAlumno } from '../../../core/api/fn/usuarios/actualizar-alumno';
import { listarUsuarios } from '../../../core/api/fn/usuarios/listar-usuarios';
import { validarTokenQrMostrador } from '../../../core/api/fn/usuarios/validar-token-qr-mostrador';
import type { BookCopyDto } from '../../../core/api/models/book-copy-dto';
import type { InventoryBookItemDto } from '../../../core/api/models/inventory-book-item-dto';
import type { KpisCirculacionDto } from '../../../core/api/models/kpis-circulacion-dto';
import type { PrestamoDetalladoDto } from '../../../core/api/models/prestamo-detallado-dto';
import type { RegistrarDevolucionDto } from '../../../core/api/models/registrar-devolucion-dto';
import type { ResultadoDevolucionDto } from '../../../core/api/models/resultado-devolucion-dto';
import type { UsuarioConCredencialDto } from '../../../core/api/models/usuario-con-credencial-dto';
import type {
  DevolucionOfflinePayload,
  TransaccionOfflineItem,
} from '../../../core/models/offline-queue.model';
import { BookCatalogService } from '../../../core/services/book-catalog.service';
import { ConnectivityObserverService } from '../../../core/services/connectivity-observer.service';
import { OfflineQueueDbService } from '../../../core/services/offline-queue-db.service';
import {
  OFFICIAL_BOOK_COVER_PLACEHOLDER,
  esPlaceholderPortadaLibro,
} from '../../../shared/directives/book-cover-fallback.directive';

export type FiltroEstadoAuditoria = 'TODOS' | 'ACTIVO' | 'DEVUELTO' | 'VENCIDO';

export interface LectorValidadoMostrador {
  id: string;
  matriculaOIdentificador: string;
  nombre: string;
  apellidos: string;
  nombreCompleto: string;
  iniciales: string;
  email: string;
  carreraOArea: string;
  fotografiaUrl: string | null;
  rol: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR';
  estado: 'PENDIENTE' | 'ACTIVO' | 'RECHAZADO' | 'SUSPENDIDO' | 'INACTIVO';
  limiteLibros: number;
  diasPrestamo: number;
  conMora: boolean;
  montoMora: number;
  credencialActiva: boolean;
  identificadorOriginal: string;
  prestamosVigentes: PrestamoDetalladoDto[];
  historialDevueltos: PrestamoDetalladoDto[];
  /**
   * `true` si el lector se aceptó sin red: sus datos y solvencia los valida el servidor
   * al sincronizar la cola offline (`POST /sync/batch`).
   */
  pendienteValidacion?: boolean;
}

export interface EjemplarEnColaMostrador {
  uidCola: string;
  identificadorCaptura: string;
  codigoInventario: string;
  titulo: string;
  autor: string;
  editorial: string;
  isbn: string | null;
  signaturaTopografica: string;
  ubicacion: string;
  portadaUrl: string;
  disponibles: number;
}

export interface EjemplarEnTallerMostrador {
  ejemplarId: string;
  codigoInventario: string;
  titulo: string;
  autor: string;
  isbn: string | null;
  pasillo: string;
  estante: string;
  estado: 'EN_REPARACION' | 'EXTRAVIADO' | 'BAJA';
  notasIncidente: string | null;
  fechaIncidente: string;
  ultimoLector: string;
  matriculaLector: string;
}

const PAGINA_INICIAL = 1;
const REGISTROS_POR_PAGINA = 8;
const LIMITE_EXPORTACION = 100;
const CLAVE_STORAGE_MULTAS_PRESTAMO = 'bibliotk_multas_por_prestamo_v1';
const CLAVE_STORAGE_PRECIOS_LIBROS = 'bibliotk_precios_libros_v1';
const CLAVE_STORAGE_CATALOGO_LOCAL = 'bibliotk_registered_materials';
const PRECIO_LIBRO_DEFAULT = 450;
const ETIQUETA_MULTA_REGEX = /\[Multa:\s*\$([0-9]+(?:\.[0-9]{1,2})?)/i;
const CODIGO_DISPLAY_REGEX = /^BC-\d{4}-([A-Z0-9]{4,8})$/i;
const TOKEN_QR_HEX_REGEX = /^[a-fA-F0-9]{32,128}$/;
const PORTADA_FALLBACK = OFFICIAL_BOOK_COVER_PLACEHOLDER;
/** Estados HTTP que indican que el servidor no es alcanzable (el Service Worker responde 504 sin red). */
const ESTADOS_SIN_CONEXION = new Set([0, 502, 503, 504]);
/** Valores por omisión del lector aceptado sin red (`MAX_LIBROS_DEFAULT` y `DIAS_PRESTAMO_DEFAULT`). */
const LIMITE_LIBROS_SIN_CONEXION = 3;
const DIAS_PRESTAMO_SIN_CONEXION = 14;
/** Id sintético de un préstamo que solo se conoce por el código del ejemplar (devolución offline). */
const PREFIJO_DEVOLUCION_POR_EJEMPLAR = 'offline-ejemplar:';
/** Códigos de inventario, ISBN o UUID que el backend acepta como `identificadorEjemplar`. */
const CODIGO_EJEMPLAR_REGEX = /^[A-Za-z0-9][A-Za-z0-9-]{2,99}$/;

const KPIS_VACIOS: KpisCirculacionDto = {
  prestamosActivos: 0,
  porVencerHoy: 0,
  vencidos: 0,
  prestadosHoy: 0,
  devueltosHoy: 0,
};

@Injectable({ providedIn: 'root' })
export class MostradorCirculacionService {
  private readonly api = inject(Api);
  private readonly bookCatalog = inject(BookCatalogService);
  private readonly offlineDb = inject(OfflineQueueDbService);
  private readonly observer = inject(ConnectivityObserverService);

  /** Lectores validados en línea durante esta sesión (solo en memoria) para atenderlos sin red. */
  private readonly lectoresEnSesion = new Map<string, LectorValidadoMostrador>();

  readonly kpis = signal<KpisCirculacionDto>(KPIS_VACIOS);
  readonly movimientos = signal<PrestamoDetalladoDto[]>([]);
  readonly ejemplaresEnTaller = signal<EjemplarEnTallerMostrador[]>([]);
  readonly cargandoTaller = signal<boolean>(false);
  readonly multasPorPrestamo = signal<Record<string, number>>(this.cargarMultasLocales());
  readonly preciosLibros = signal<Record<string, number>>(this.cargarPreciosLocales());
  readonly cargandoKpis = signal<boolean>(false);
  readonly cargandoTabla = signal<boolean>(false);
  readonly exportando = signal<boolean>(false);
  readonly errorTabla = signal<string | null>(null);

  readonly pagina = signal<number>(PAGINA_INICIAL);
  readonly limite = signal<number>(REGISTROS_POR_PAGINA);
  readonly totalItems = signal<number>(0);
  readonly filtroEstado = signal<FiltroEstadoAuditoria>('TODOS');
  readonly terminoBusqueda = signal<string>('');

  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.totalItems() / this.limite())));

  readonly desde = computed(() =>
    this.totalItems() === 0 ? 0 : (this.pagina() - 1) * this.limite() + 1,
  );

  readonly hasta = computed(() => Math.min(this.pagina() * this.limite(), this.totalItems()));

  async cargarTodo(): Promise<void> {
    await Promise.all([
      this.cargarKpis(),
      this.cargarMovimientos(),
      this.cargarEjemplaresEnTaller(),
    ]);
  }

  async cargarEjemplaresEnTaller(): Promise<void> {
    this.cargandoTaller.set(true);
    try {
      const respuesta = await this.api.invoke(listarPrestamos, {
        page: 1,
        limit: LIMITE_EXPORTACION,
        estado: 'DEVUELTO',
      });

      const mapaUnicos = new Map<string, EjemplarEnTallerMostrador>();
      for (const mov of respuesta.items) {
        const estadoActual = mov.ejemplar.estado;
        if (
          estadoActual !== 'EN_REPARACION' &&
          estadoActual !== 'EXTRAVIADO' &&
          estadoActual !== 'BAJA'
        ) {
          continue;
        }
        if (mapaUnicos.has(mov.ejemplar.id)) {
          continue;
        }

        mapaUnicos.set(mov.ejemplar.id, {
          ejemplarId: mov.ejemplar.id,
          codigoInventario: mov.ejemplar.codigoInventario,
          titulo: mov.ejemplar.titulo,
          autor: mov.ejemplar.autor,
          isbn: mov.ejemplar.isbn,
          pasillo: mov.ejemplar.pasillo,
          estante: mov.ejemplar.estante,
          estado: estadoActual,
          notasIncidente: mov.notasDevolucion,
          fechaIncidente: mov.fechaDevolucionReal ?? mov.fechaPrestamo,
          ultimoLector: mov.lector.nombreCompleto,
          matriculaLector: mov.lector.matriculaOIdentificador,
        });
      }

      this.ejemplaresEnTaller.set(Array.from(mapaUnicos.values()));
    } catch {
      // No interrumpir el resto del mostrador si falla la consulta del taller
    } finally {
      this.cargandoTaller.set(false);
    }
  }

  async reingresarEjemplarAEstante(params: {
    ejemplarId: string;
    estado: 'DISPONIBLE' | 'EN_REPARACION' | 'BAJA';
    pasillo: string;
    estante: string;
    observacionesCondicion?: string;
  }): Promise<BookCopyDto> {
    const actualizado = await this.api.invoke(updateBookCopyStatus, {
      id: params.ejemplarId,
      body: {
        estado: params.estado,
        pasillo: params.pasillo.trim() || undefined,
        estante: params.estante.trim() || undefined,
        observacionesCondicion: params.observacionesCondicion?.trim() || null,
      },
    });

    await Promise.all([this.cargarTodo(), this.bookCatalog.loadFromApi()]);
    return actualizado;
  }

  async cargarKpis(): Promise<void> {
    this.cargandoKpis.set(true);
    try {
      const kpis = await this.api.invoke(obtenerKpisCirculacion, {});
      this.kpis.set(kpis);
    } catch {
      // Mantiene valores actuales si aún no hay conexión
    } finally {
      this.cargandoKpis.set(false);
    }
  }

  async cargarMovimientos(): Promise<void> {
    this.cargandoTabla.set(true);
    this.errorTabla.set(null);

    try {
      const estadoFiltro = this.filtroEstado();
      const respuesta = await this.api.invoke(listarPrestamos, {
        page: this.pagina(),
        limit: this.limite(),
        estado: estadoFiltro === 'TODOS' ? undefined : estadoFiltro,
        soloVencidos: estadoFiltro === 'VENCIDO' ? true : undefined,
        search: this.terminoBusqueda().trim() || undefined,
      });

      this.movimientos.set(respuesta.items);
      this.totalItems.set(respuesta.meta.totalItems);

      if (respuesta.meta.page !== this.pagina()) {
        this.pagina.set(respuesta.meta.page);
      }
    } catch (error: unknown) {
      this.errorTabla.set(this.mensajeDeError(error));
      this.movimientos.set([]);
      this.totalItems.set(0);
    } finally {
      this.cargandoTabla.set(false);
    }
  }

  async cambiarFiltroEstado(estado: FiltroEstadoAuditoria): Promise<void> {
    this.filtroEstado.set(estado);
    this.pagina.set(PAGINA_INICIAL);
    await this.cargarMovimientos();
  }

  async buscarEnMovimientos(termino: string): Promise<void> {
    this.terminoBusqueda.set(termino);
    this.pagina.set(PAGINA_INICIAL);
    await this.cargarMovimientos();
  }

  async irAPagina(pagina: number): Promise<void> {
    const destino = Math.min(Math.max(pagina, 1), this.totalPaginas());
    if (destino === this.pagina()) {
      return;
    }

    this.pagina.set(destino);
    await this.cargarMovimientos();
  }

  async validarLectorMostrador(identificador: string): Promise<LectorValidadoMostrador> {
    const limpio = identificador.trim();
    if (!limpio) {
      throw new Error('Ingrese la matrícula, identificador o escanee el código QR del lector.');
    }

    try {
      const lector = await this.validarLectorEnLinea(limpio);
      this.recordarLector(lector);
      return lector;
    } catch (error: unknown) {
      if (!this.esErrorDeRed(error)) {
        throw error;
      }
      void this.observer.verificarSaludInmediata();
      return this.lectorSinConexion(limpio);
    }
  }

  private async validarLectorEnLinea(limpio: string): Promise<LectorValidadoMostrador> {
    let usuarioBase: {
      id: string;
      matriculaOIdentificador: string;
      nombre: string;
      apellidos: string;
      email: string;
      carreraOArea: string | null;
      fotografiaUrl: string | null;
      rol: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR';
      estado: 'PENDIENTE' | 'ACTIVO' | 'RECHAZADO' | 'SUSPENDIDO' | 'INACTIVO';
      limiteLibros: number;
      diasPrestamo: number;
      conMora: boolean;
      montoMora: number;
      credencialActiva: boolean;
    } | null = null;

    if (TOKEN_QR_HEX_REGEX.test(limpio)) {
      try {
        const validacionQr = await this.api.invoke(validarTokenQrMostrador, {
          token: limpio,
        });
        const u = validacionQr.usuario;

        // El contrato generado de `UsuarioPublicoDto` no expone la solvencia,
        // por eso se hidrata desde el padrón sin repetir la búsqueda por texto.
        let conMora = false;
        let montoMora = 0;
        try {
          const padronSolvencia = await this.api.invoke(listarUsuarios, {
            page: 1,
            limit: 20,
            search: u.matriculaOIdentificador,
          });
          const registro = padronSolvencia.data.find(
            (item) => item.matriculaOIdentificador === u.matriculaOIdentificador,
          );
          conMora = registro?.conMora ?? false;
          montoMora = registro?.montoMora ?? 0;
        } catch {
          // El QR ya fue validado; sin solvencia se conservan los valores neutros.
        }

        usuarioBase = {
          id: u.id,
          matriculaOIdentificador: u.matriculaOIdentificador,
          nombre: u.nombre,
          apellidos: u.apellidos,
          email: u.email,
          carreraOArea: u.carreraOArea,
          fotografiaUrl: u.fotografiaUrl,
          rol: u.rol,
          estado: u.estado,
          limiteLibros: u.limiteLibros || 3,
          diasPrestamo: u.diasPrestamo || 14,
          conMora,
          montoMora,
          credencialActiva: validacionQr.credencialQr.estaActiva,
        };
      } catch {
        // Si falla la verificación QR directa, continuar con la búsqueda por texto
      }
    }

    try {
      const padronRes = await this.api.invoke(listarUsuarios, {
        page: 1,
        limit: 20,
        search: limpio,
      });

      const exacto = padronRes.data.find(
        (u: UsuarioConCredencialDto) =>
          u.matriculaOIdentificador.toLowerCase() === limpio.toLowerCase() ||
          u.id.toLowerCase() === limpio.toLowerCase() ||
          u.email.toLowerCase() === limpio.toLowerCase() ||
          u.credencialQr?.qrTokenHash?.toLowerCase() === limpio.toLowerCase(),
      );

      const candidato = exacto ?? padronRes.data[0];
      if (candidato) {
        usuarioBase = {
          id: candidato.id,
          matriculaOIdentificador: candidato.matriculaOIdentificador,
          nombre: candidato.nombre,
          apellidos: candidato.apellidos,
          email: candidato.email,
          carreraOArea: candidato.carreraOArea,
          fotografiaUrl: candidato.fotografiaUrl,
          rol: candidato.rol,
          estado: candidato.estado,
          limiteLibros: candidato.limiteLibros || 3,
          diasPrestamo: candidato.diasPrestamo || 14,
          conMora: candidato.conMora,
          montoMora: candidato.montoMora ?? 0,
          credencialActiva: candidato.credencialQr?.estaActiva ?? true,
        };
      }
    } catch {
      // Continuar con validación por token QR si la búsqueda directa no resolvió
    }

    if (!usuarioBase) {
      const validacionQr = await this.api.invoke(validarTokenQrMostrador, {
        token: limpio,
      });
      const u = validacionQr.usuario;
      usuarioBase = {
        id: u.id,
        matriculaOIdentificador: u.matriculaOIdentificador,
        nombre: u.nombre,
        apellidos: u.apellidos,
        email: u.email,
        carreraOArea: u.carreraOArea,
        fotografiaUrl: u.fotografiaUrl,
        rol: u.rol,
        estado: u.estado,
        limiteLibros: u.limiteLibros || 3,
        diasPrestamo: u.diasPrestamo || 14,
        conMora: false,
        montoMora: 0,
        credencialActiva: validacionQr.credencialQr.estaActiva,
      };
    }

    const prestamosUsuario = await this.api.invoke(listarPrestamos, {
      page: 1,
      limit: 50,
      usuarioId: usuarioBase.id,
    });

    const vigentes = prestamosUsuario.items.filter(
      (p) => p.estado === 'ACTIVO' || p.estado === 'VENCIDO',
    );
    const historial = prestamosUsuario.items.filter((p) => p.estado === 'DEVUELTO');

    const nombreCompleto = `${usuarioBase.nombre} ${usuarioBase.apellidos}`.trim();
    const partes = nombreCompleto.split(/\s+/).filter(Boolean);
    const iniciales =
      partes.length >= 2
        ? `${partes[0][0]}${partes[1][0]}`.toUpperCase()
        : (partes[0]?.substring(0, 2) ?? 'US').toUpperCase();

    return {
      ...usuarioBase,
      nombreCompleto,
      iniciales,
      carreraOArea: usuarioBase.carreraOArea ?? 'Ingeniería y Tecnología',
      identificadorOriginal: limpio,
      prestamosVigentes: vigentes,
      historialDevueltos: historial,
    };
  }

  async resolverEjemplarParaCola(codigoOIsbn: string): Promise<EjemplarEnColaMostrador> {
    const limpio = codigoOIsbn.trim();
    if (!limpio) {
      throw new Error('Escanee o ingrese un código de barras, código de inventario o ISBN.');
    }

    const esCodigoEjemplarReal = /^BTK-/i.test(limpio);
    const esCodigoDisplayInventario = CODIGO_DISPLAY_REGEX.test(limpio);
    let libroCoincidente: InventoryBookItemDto | undefined;

    try {
      if (!esCodigoDisplayInventario) {
        const resDirecta = await this.api.invoke(getBooksInventory, {
          page: 1,
          limit: 20,
          search: limpio,
        });
        libroCoincidente = resDirecta.data[0];
      }

      if (!libroCoincidente) {
        const resGeneral = await this.api.invoke(getBooksInventory, {
          page: 1,
          limit: 100,
        });
        libroCoincidente = this.emparejarLibroPorCodigoOId(limpio, resGeneral.data);
      }
    } catch {
      // Permitir encolar código directo si aún no responde inventario
    }

    if (libroCoincidente) {
      if (libroCoincidente.availableCopies <= 0) {
        throw new Error(
          `El título "${libroCoincidente.titulo}" no tiene ejemplares disponibles actualmente (0 disponibles).`,
        );
      }

      // El backend POST /prestamos acepta: UUID de ejemplar, codigo_inventario (BTK-...) o ISBN.
      // Si el usuario ingresó el código visual del inventario (BC-2026-XXXXX) o el título del libro,
      // enviamos el ISBN real del libro para que el servidor asigne automáticamente un ejemplar DISPONIBLE.
      if (!esCodigoEjemplarReal && !libroCoincidente.isbn) {
        throw new Error(
          `El libro "${libroCoincidente.titulo}" no tiene ISBN registrado; capture el código de inventario físico (BTK-...) del ejemplar.`,
        );
      }

      const identificadorParaBackend = esCodigoEjemplarReal
        ? limpio
        : (libroCoincidente.isbn ?? limpio);

      const codigoMostrar = esCodigoEjemplarReal
        ? limpio.toUpperCase()
        : (libroCoincidente.isbn ?? limpio.toUpperCase());

      const portadaValida =
        libroCoincidente.portadaUrl && !esPlaceholderPortadaLibro(libroCoincidente.portadaUrl)
          ? libroCoincidente.portadaUrl
          : PORTADA_FALLBACK;

      return {
        uidCola: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        identificadorCaptura: identificadorParaBackend,
        codigoInventario: codigoMostrar,
        titulo: libroCoincidente.titulo,
        autor: libroCoincidente.autor,
        editorial: libroCoincidente.editorial ?? 'Editorial Universitaria',
        isbn: libroCoincidente.isbn,
        signaturaTopografica: this.generarSignatura(libroCoincidente),
        ubicacion: 'Sala General · Nivel 2',
        portadaUrl: portadaValida,
        disponibles: libroCoincidente.availableCopies,
      };
    }

    if (esCodigoDisplayInventario) {
      throw new Error(
        `No se encontró un libro en inventario correspondiente al código "${limpio.toUpperCase()}". Verifique el ISBN o el código de ejemplar (BTK-...).`,
      );
    }

    return {
      uidCola: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      identificadorCaptura: limpio,
      codigoInventario: limpio.toUpperCase(),
      titulo: `Ejemplar físico (${limpio.toUpperCase()})`,
      autor: 'Verificación directa en servidor al confirmar',
      editorial: 'Acervo Institucional Biblio-TK',
      isbn: null,
      signaturaTopografica: 'CAT · ACERVO',
      ubicacion: 'Mostrador Central',
      portadaUrl: PORTADA_FALLBACK,
      disponibles: 1,
    };
  }

  async confirmarDespachoPrestamos(
    lector: LectorValidadoMostrador,
    cola: EjemplarEnColaMostrador[],
    diasPrestamoSeleccionados: number,
  ): Promise<PrestamoDetalladoDto[]> {
    const creados: PrestamoDetalladoDto[] = [];
    const sinteticos: PrestamoDetalladoDto[] = [];
    const plazoDias = Math.max(1, Math.trunc(diasPrestamoSeleccionados));
    const requiereAjusteTemporalPlazo =
      lector.rol === 'LECTOR' && plazoDias !== lector.diasPrestamo;
    let redDisponible = this.observer.isOnline();
    let plazoAjustadoEnServidor = false;

    if (requiereAjusteTemporalPlazo && redDisponible) {
      try {
        await this.api.invoke(actualizarAlumno, {
          id: lector.id,
          body: { diasPrestamo: plazoDias },
        });
        plazoAjustadoEnServidor = true;
      } catch (error: unknown) {
        if (!this.esErrorDeRed(error)) {
          throw error;
        }
        redDisponible = false;
      }
    }

    try {
      for (const item of cola) {
        if (!redDisponible) {
          const encolada = await this.encolarPrestamoLocal(lector, item, plazoDias);
          sinteticos.push(
            this.crearPrestamoSintetico(lector, item, plazoDias, encolada.idTransaccionLocal),
          );
          continue;
        }

        try {
          const prestamo = await this.api.invoke(registrarPrestamo, {
            body: {
              identificadorUsuario: lector.matriculaOIdentificador,
              identificadorEjemplar: item.identificadorCaptura,
              creadoOffline: false,
            },
          });
          creados.push(prestamo);
        } catch (error: unknown) {
          if (!this.esErrorDeRed(error)) {
            throw error;
          }

          redDisponible = false;
          void this.observer.verificarSaludInmediata();
          const encolada = await this.encolarPrestamoLocal(lector, item, plazoDias);
          sinteticos.push(
            this.crearPrestamoSintetico(lector, item, plazoDias, encolada.idTransaccionLocal),
          );
        }
      }
    } finally {
      if (requiereAjusteTemporalPlazo && plazoAjustadoEnServidor) {
        try {
          await this.api.invoke(actualizarAlumno, {
            id: lector.id,
            body: { diasPrestamo: lector.diasPrestamo },
          });
        } catch {
          // Si falla la restauración del plazo por defecto, no bloquea los préstamos ya registrados
        }
      }
    }

    if (sinteticos.length > 0) {
      this.recordarLector({
        ...lector,
        prestamosVigentes: [...lector.prestamosVigentes, ...sinteticos],
      });
    }

    if (redDisponible) {
      await this.cargarTodo();
    } else {
      await this.offlineDb.refrescarEstadoLocal();
    }

    return [...creados, ...sinteticos];
  }

  async buscarPrestamoActivoParaDevolucion(termino: string): Promise<PrestamoDetalladoDto[]> {
    const limpio = termino.trim();
    try {
      const respuesta = await this.api.invoke(listarPrestamos, {
        page: 1,
        limit: 25,
        search: limpio || undefined,
      });

      return respuesta.items.filter((p) => p.estado === 'ACTIVO' || p.estado === 'VENCIDO');
    } catch (error: unknown) {
      if (!this.esErrorDeRed(error)) {
        throw error;
      }
      void this.observer.verificarSaludInmediata();
      return this.buscarPrestamosSinConexion(limpio);
    }
  }

  async obtenerDetallePrestamo(id: string): Promise<PrestamoDetalladoDto> {
    return this.api.invoke(obtenerPrestamoPorId, { id });
  }

  async registrarDevolucion(
    prestamoId: string,
    dto: RegistrarDevolucionDto,
    prestamoContexto?: PrestamoDetalladoDto,
  ): Promise<ResultadoDevolucionDto> {
    let notasEnriquecidas = dto.notasDevolucion?.trim();
    if (
      dto.devueltoConDanos &&
      dto.montoMultaDano !== undefined &&
      dto.montoMultaDano > 0 &&
      (!notasEnriquecidas || !ETIQUETA_MULTA_REGEX.test(notasEnriquecidas))
    ) {
      const etiquetaMonto = `[Multa: $${dto.montoMultaDano.toFixed(2)} MXN]`;
      notasEnriquecidas = notasEnriquecidas
        ? `${notasEnriquecidas} ${etiquetaMonto}`
        : etiquetaMonto;
    }

    // Un préstamo que solo existe en la cola local se devuelve también por la cola.
    const referenciaLocal = await this.referenciaDevolucionLocal(prestamoId);
    if (referenciaLocal) {
      return this.encolarDevolucionLocal(
        referenciaLocal,
        prestamoId,
        dto,
        notasEnriquecidas,
        prestamoContexto,
      );
    }

    let resultado: ResultadoDevolucionDto;
    try {
      resultado = await this.api.invoke(registrarDevolucionPorId, {
        id: prestamoId,
        body: {
          ...dto,
          notasDevolucion: notasEnriquecidas,
        },
      });
    } catch (error: unknown) {
      if (!this.esErrorDeRed(error)) {
        throw error;
      }

      return this.encolarDevolucionLocal(
        { prestamoId },
        prestamoId,
        dto,
        notasEnriquecidas,
        prestamoContexto,
      );
    }

    const totalMultasGeneradas = resultado.multasGeneradas.reduce(
      (acc, m) => acc + Number(m.monto || 0),
      0,
    );
    if (totalMultasGeneradas > 0) {
      this.guardarMultaLocal(prestamoId, totalMultasGeneradas);
    }

    await this.cargarTodo();
    return resultado;
  }

  private async encolarDevolucionLocal(
    referencia: Pick<
      DevolucionOfflinePayload,
      'prestamoId' | 'prestamoIdTransaccionLocal' | 'identificadorEjemplar'
    >,
    prestamoId: string,
    dto: RegistrarDevolucionDto,
    notasEnriquecidas: string | undefined,
    prestamoContexto?: PrestamoDetalladoDto,
  ): Promise<ResultadoDevolucionDto> {
    await this.offlineDb.encolarDevolucion({
      ...referencia,
      devueltoConDanos: dto.devueltoConDanos,
      notasDevolucion: notasEnriquecidas,
      estadoEjemplarDestino: dto.estadoEjemplarDestino,
      montoMultaDano: dto.montoMultaDano,
      nombreLector:
        prestamoContexto?.lector.nombreCompleto ?? prestamoContexto?.lector.matriculaOIdentificador,
      matriculaLector: prestamoContexto?.lector.matriculaOIdentificador,
      tituloEjemplar: prestamoContexto?.ejemplar.titulo,
      codigoInventario: prestamoContexto?.ejemplar.codigoInventario,
    });
    void this.observer.verificarSaludInmediata();
    await this.offlineDb.refrescarEstadoLocal();

    return {
      prestamo: prestamoContexto
        ? {
            ...prestamoContexto,
            estado: 'DEVUELTO',
            estatusVigencia: 'DEVUELTO',
            devueltoConDanos: dto.devueltoConDanos,
            fechaDevolucionReal: new Date().toISOString(),
            notasDevolucion: notasEnriquecidas ?? null,
          }
        : this.crearDevolucionSintetica(prestamoId, dto, notasEnriquecidas),
      multasGeneradas: [],
      mensajeResumen:
        'Devolución guardada localmente en IndexedDB. Se sincronizará automáticamente al volver la red.',
    };
  }

  /**
   * Referencia de cola para préstamos que el servidor aún no conoce: los capturados offline
   * (por `idTransaccionLocal`) y los que solo se identificaron por el código del ejemplar.
   */
  private async referenciaDevolucionLocal(
    prestamoId: string,
  ): Promise<Pick<
    DevolucionOfflinePayload,
    'prestamoIdTransaccionLocal' | 'identificadorEjemplar'
  > | null> {
    if (prestamoId.startsWith(PREFIJO_DEVOLUCION_POR_EJEMPLAR)) {
      return { identificadorEjemplar: prestamoId.slice(PREFIJO_DEVOLUCION_POR_EJEMPLAR.length) };
    }

    const cola = await this.offlineDb.obtenerTodos();
    const esPrestamoLocal = cola.some(
      (item) => item.tipoOperacion === 'PRESTAMO' && item.idTransaccionLocal === prestamoId,
    );
    return esPrestamoLocal ? { prestamoIdTransaccionLocal: prestamoId } : null;
  }

  /**
   * Sin red, busca préstamos por devolver entre los movimientos ya cargados y los préstamos de la
   * cola offline. Si nada coincide y el término es un código, ofrece devolver por ejemplar.
   */
  private async buscarPrestamosSinConexion(termino: string): Promise<PrestamoDetalladoDto[]> {
    const buscado = termino.toLowerCase();
    const coincide = (prestamo: PrestamoDetalladoDto): boolean =>
      !buscado ||
      [
        prestamo.ejemplar.codigoInventario,
        prestamo.ejemplar.titulo,
        prestamo.ejemplar.isbn,
        prestamo.lector.matriculaOIdentificador,
        prestamo.lector.nombreCompleto,
      ].some((valor) => valor?.toLowerCase().includes(buscado));

    const cola = await this.offlineDb.obtenerTodos();
    const devueltosEnCola = new Set(
      cola
        .filter((item) => item.tipoOperacion === 'DEVOLUCION')
        .map(
          (item) =>
            item.devolucionPayload?.prestamoIdTransaccionLocal ??
            item.devolucionPayload?.prestamoId,
        ),
    );

    const delServidor = this.movimientos().filter(
      (p) =>
        (p.estado === 'ACTIVO' || p.estado === 'VENCIDO') &&
        !devueltosEnCola.has(p.id) &&
        coincide(p),
    );
    const deLaCola = cola
      .filter(
        (item) =>
          item.tipoOperacion === 'PRESTAMO' &&
          item.estado === 'PENDIENTE' &&
          !devueltosEnCola.has(item.idTransaccionLocal),
      )
      .map((item) => this.prestamoDesdeCola(item))
      .filter(coincide);

    const candidatos = [...delServidor, ...deLaCola];
    if (candidatos.length === 0 && CODIGO_EJEMPLAR_REGEX.test(termino)) {
      return [this.prestamoPorCodigoEjemplar(termino)];
    }
    return candidatos;
  }

  private prestamoDesdeCola(item: TransaccionOfflineItem): PrestamoDetalladoDto {
    const payload = item.prestamoPayload;
    const codigo = payload?.codigoInventario ?? payload?.identificadorEjemplar ?? '';
    const matricula = payload?.matriculaLector ?? payload?.identificadorUsuario ?? '';
    return this.construirPrestamoOffline({
      id: item.idTransaccionLocal,
      fechaPrestamo: new Date(item.timestampEventoLocal),
      diasPrestamo: payload?.diasPrestamo ?? DIAS_PRESTAMO_SIN_CONEXION,
      lector: {
        id: matricula,
        nombreCompleto: payload?.nombreLector ?? matricula,
        matriculaOIdentificador: matricula,
        email: '',
        carreraOArea: null,
      },
      ejemplar: {
        id: payload?.identificadorEjemplar ?? codigo,
        libroId: payload?.identificadorEjemplar ?? codigo,
        codigoInventario: codigo,
        titulo: payload?.tituloEjemplar ?? `Ejemplar físico (${codigo})`,
        autor: '',
        isbn: null,
        estado: 'PRESTADO',
        pasillo: '',
        estante: '',
        portadaUrl: PORTADA_FALLBACK,
        signaturaTopografica: '',
      },
    });
  }

  private prestamoPorCodigoEjemplar(codigo: string): PrestamoDetalladoDto {
    const codigoMayusculas = codigo.toUpperCase();
    return this.construirPrestamoOffline({
      id: `${PREFIJO_DEVOLUCION_POR_EJEMPLAR}${codigo}`,
      fechaPrestamo: new Date(),
      diasPrestamo: 0,
      lector: {
        id: `${PREFIJO_DEVOLUCION_POR_EJEMPLAR}${codigo}`,
        nombreCompleto: 'Lector pendiente de validación',
        matriculaOIdentificador: 'Se resolverá al sincronizar',
        email: '',
        carreraOArea: null,
      },
      ejemplar: {
        id: codigo,
        libroId: codigo,
        codigoInventario: codigoMayusculas,
        titulo: `Ejemplar ${codigoMayusculas} (pendiente de validación)`,
        autor: '',
        isbn: null,
        estado: 'PRESTADO',
        pasillo: '',
        estante: '',
        portadaUrl: PORTADA_FALLBACK,
        signaturaTopografica: '',
      },
    });
  }

  private recordarLector(lector: LectorValidadoMostrador): void {
    for (const clave of [lector.identificadorOriginal, lector.matriculaOIdentificador, lector.id]) {
      if (clave) {
        this.lectoresEnSesion.set(clave.toLowerCase(), lector);
      }
    }
  }

  private lectorSinConexion(identificador: string): LectorValidadoMostrador {
    const enSesion = this.lectoresEnSesion.get(identificador.toLowerCase());
    if (enSesion) {
      return { ...enSesion, identificadorOriginal: identificador };
    }

    return {
      id: identificador,
      matriculaOIdentificador: identificador,
      nombre: 'Lector',
      apellidos: 'pendiente de validación',
      nombreCompleto: 'Lector pendiente de validación',
      iniciales: 'PV',
      email: '',
      carreraOArea: 'Se validará al sincronizar',
      fotografiaUrl: null,
      rol: 'LECTOR',
      estado: 'ACTIVO',
      limiteLibros: LIMITE_LIBROS_SIN_CONEXION,
      diasPrestamo: DIAS_PRESTAMO_SIN_CONEXION,
      conMora: false,
      montoMora: 0,
      credencialActiva: true,
      identificadorOriginal: identificador,
      prestamosVigentes: [],
      historialDevueltos: [],
      pendienteValidacion: true,
    };
  }

  obtenerMontoMultaPrestamo(mov: PrestamoDetalladoDto): number {
    const guardado = this.multasPorPrestamo()[mov.id];
    if (typeof guardado === 'number' && guardado > 0) {
      return guardado;
    }

    let montoDano = 0;
    if (mov.notasDevolucion) {
      const coincidencia = ETIQUETA_MULTA_REGEX.exec(mov.notasDevolucion);
      if (coincidencia?.[1]) {
        const parseado = Number(coincidencia[1]);
        if (Number.isFinite(parseado) && parseado > 0) {
          montoDano = parseado;
        }
      }
    }

    const montoRetraso = mov.diasRetraso > 0 ? mov.diasRetraso * 15 : 0;
    return montoDano + montoRetraso;
  }

  async renovarPrestamo(prestamoId: string): Promise<PrestamoDetalladoDto> {
    const renovado = await this.api.invoke(renovarPrestamo, { id: prestamoId });
    await this.cargarTodo();
    return renovado;
  }

  async exportarTurnoCsv(): Promise<void> {
    this.exportando.set(true);
    try {
      const estadoFiltro = this.filtroEstado();
      const respuesta = await this.api.invoke(listarPrestamos, {
        page: 1,
        limit: LIMITE_EXPORTACION,
        estado: estadoFiltro === 'TODOS' ? undefined : estadoFiltro,
        search: this.terminoBusqueda().trim() || undefined,
      });

      const cabeceras = [
        'ID Prestamo',
        'Fecha Salida',
        'Fecha Limite',
        'Fecha Devolucion',
        'Tipo Operacion',
        'Estado',
        'Vigencia',
        'Lector',
        'Matricula',
        'Titulo Material',
        'Autor',
        'Codigo Barras',
        'Dias Retraso',
        'Devuelto Con Danos',
      ];

      const filasCsv = respuesta.items.map((p) => [
        p.id,
        p.fechaPrestamo,
        p.fechaLimite,
        p.fechaDevolucionReal ?? '',
        p.estado === 'DEVUELTO' ? 'DEVOLUCION' : 'PRESTAMO',
        p.estado,
        p.estatusVigencia,
        p.lector.nombreCompleto,
        p.lector.matriculaOIdentificador,
        p.ejemplar.titulo,
        p.ejemplar.autor,
        p.ejemplar.codigoInventario,
        String(p.diasRetraso),
        p.devueltoConDanos ? 'SI' : 'NO',
      ]);

      const contenido = [cabeceras, ...filasCsv]
        .map((fila) =>
          fila.map((celda) => `"${String(celda ?? '').replace(/"/g, '""')}"`).join(','),
        )
        .join('\r\n');

      const blob = new Blob([`\uFEFF${contenido}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `auditoria-mostrador-turno-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(enlace);
      enlace.click();
      document.body.removeChild(enlace);
      URL.revokeObjectURL(url);
    } finally {
      this.exportando.set(false);
    }
  }

  mensajeDeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const cuerpo: unknown = error.error;
      if (typeof cuerpo === 'string' && cuerpo.trim().length > 0) {
        return cuerpo;
      }
      if (cuerpo && typeof cuerpo === 'object') {
        const mensaje = (cuerpo as { message?: unknown }).message;
        if (Array.isArray(mensaje)) {
          return mensaje.filter((item) => typeof item === 'string').join(' ');
        }
        if (typeof mensaje === 'string' && mensaje.trim().length > 0) {
          return mensaje;
        }
      }
      if (error.status === 0) {
        return 'No se pudo conectar con el servidor de Biblio-TK (puerto 3000).';
      }
      return `Error (${error.status}): No se pudo procesar la operación de circulación.`;
    }
    if (error instanceof Error && error.message.trim().length > 0) {
      return error.message;
    }
    return 'Ocurrió un error inesperado en el módulo de circulación.';
  }

  private async encolarPrestamoLocal(
    lector: LectorValidadoMostrador,
    item: EjemplarEnColaMostrador,
    diasPrestamo: number,
  ): Promise<TransaccionOfflineItem> {
    return this.offlineDb.encolarPrestamo({
      identificadorUsuario: lector.matriculaOIdentificador,
      identificadorEjemplar: item.identificadorCaptura,
      nombreLector: lector.nombreCompleto,
      matriculaLector: lector.matriculaOIdentificador,
      tituloEjemplar: item.titulo,
      codigoInventario: item.codigoInventario,
      diasPrestamo,
    });
  }

  private crearPrestamoSintetico(
    lector: LectorValidadoMostrador,
    item: EjemplarEnColaMostrador,
    diasPrestamo: number,
    idTransaccionLocal: string,
  ): PrestamoDetalladoDto {
    return this.construirPrestamoOffline({
      id: idTransaccionLocal,
      fechaPrestamo: new Date(),
      diasPrestamo,
      lector: {
        id: lector.id,
        nombreCompleto: lector.nombreCompleto,
        matriculaOIdentificador: lector.matriculaOIdentificador,
        email: lector.email,
        carreraOArea: lector.carreraOArea,
      },
      ejemplar: {
        id: item.identificadorCaptura,
        libroId: item.identificadorCaptura,
        codigoInventario: item.codigoInventario,
        titulo: item.titulo,
        autor: item.autor,
        isbn: item.isbn,
        estado: 'PRESTADO',
        pasillo: '',
        estante: '',
        portadaUrl: item.portadaUrl,
        signaturaTopografica: item.signaturaTopografica,
      },
    });
  }

  private construirPrestamoOffline(datos: {
    id: string;
    fechaPrestamo: Date;
    diasPrestamo: number;
    lector: PrestamoDetalladoDto['lector'];
    ejemplar: PrestamoDetalladoDto['ejemplar'];
  }): PrestamoDetalladoDto {
    const fechaLimite = new Date(datos.fechaPrestamo.getTime() + datos.diasPrestamo * 86_400_000);

    return {
      id: datos.id,
      creadoOffline: true,
      estado: 'ACTIVO',
      estatusVigencia: 'EN_TIEMPO',
      diasRestantes: datos.diasPrestamo,
      diasRetraso: 0,
      devueltoConDanos: false,
      fechaPrestamo: datos.fechaPrestamo.toISOString(),
      fechaLimite: fechaLimite.toISOString(),
      fechaDevolucionReal: null,
      fechaHabilitacionRenovacion: null,
      notasDevolucion: null,
      bibliotecarioSalidaId: null,
      bibliotecarioRecepcionId: null,
      puedeRenovarse: false,
      motivoNoRenovable: 'Sincronización offline pendiente.',
      renovacionesDisponibles: 0,
      renovacionesUsadas: 0,
      lector: datos.lector,
      ejemplar: datos.ejemplar,
    };
  }

  private crearDevolucionSintetica(
    prestamoId: string,
    dto: RegistrarDevolucionDto,
    notasDevolucion?: string,
  ): PrestamoDetalladoDto {
    const ahora = new Date().toISOString();

    return {
      id: prestamoId,
      creadoOffline: true,
      estado: 'DEVUELTO',
      estatusVigencia: 'DEVUELTO',
      diasRestantes: 0,
      diasRetraso: 0,
      devueltoConDanos: dto.devueltoConDanos,
      fechaPrestamo: ahora,
      fechaLimite: ahora,
      fechaDevolucionReal: ahora,
      fechaHabilitacionRenovacion: null,
      notasDevolucion: notasDevolucion ?? null,
      bibliotecarioSalidaId: null,
      bibliotecarioRecepcionId: null,
      puedeRenovarse: false,
      motivoNoRenovable: null,
      renovacionesDisponibles: 0,
      renovacionesUsadas: 0,
      lector: {
        id: prestamoId,
        nombreCompleto: 'Devolución registrada offline',
        matriculaOIdentificador: prestamoId,
        email: '',
        carreraOArea: null,
      },
      ejemplar: {
        id: prestamoId,
        libroId: prestamoId,
        codigoInventario: 'OFFLINE',
        titulo: 'Ejemplar pendiente de sincronizar',
        autor: '',
        isbn: null,
        estado: dto.estadoEjemplarDestino ?? 'DISPONIBLE',
        pasillo: '',
        estante: '',
        portadaUrl: PORTADA_FALLBACK,
        signaturaTopografica: '',
      },
    };
  }

  private esErrorDeRed(error: unknown): boolean {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return true;
    }
    if (!this.observer.isOnline()) {
      return true;
    }
    const estado =
      error instanceof HttpErrorResponse
        ? error.status
        : typeof error === 'object' && error !== null && 'status' in error
          ? (error as { status?: unknown }).status
          : undefined;
    return typeof estado === 'number' && ESTADOS_SIN_CONEXION.has(estado);
  }

  private emparejarLibroPorCodigoOId(
    codigo: string,
    items: InventoryBookItemDto[],
  ): InventoryBookItemDto | undefined {
    const limpio = codigo.trim();
    const upper = limpio.toUpperCase();
    const normalizadoIsbn = limpio.replace(/[-\s]/g, '').toLowerCase();

    // 1. Coincidencia por código visual de Inventario General: BC-YYYY-<últimos 5 chars de libros.id>
    const matchDisplay = CODIGO_DISPLAY_REGEX.exec(limpio);
    if (matchDisplay?.[1]) {
      const sufijoId = matchDisplay[1].toLowerCase();
      const porSufijo = items.find((b) => b.id.toLowerCase().endsWith(sufijoId));
      if (porSufijo) return porSufijo;
    }

    // 2. Coincidencia exacta por UUID de libro o ISBN normalizado
    const porIdOIsbn = items.find(
      (b) =>
        b.id.toLowerCase() === limpio.toLowerCase() ||
        (b.isbn && b.isbn.replace(/[-\s]/g, '').toLowerCase() === normalizadoIsbn),
    );
    if (porIdOIsbn) return porIdOIsbn;

    // 3. Coincidencia por prefijos conocidos del seed (BTK-2026-CC..., DD..., etc.)
    const mapaPrefijos: Record<string, string> = {
      CC: 'Clean Code',
      DD: 'Designing Data-Intensive',
      CA: 'Cien años de soledad',
      LS: 'El laberinto de la soledad',
      BH: 'Breves respuestas',
      CH: 'Crónicas Históricas',
    };

    for (const [prefijo, fragmentoTitulo] of Object.entries(mapaPrefijos)) {
      if (upper.includes(`-${prefijo}`)) {
        const encontrado = items.find((b) =>
          b.titulo.toLowerCase().includes(fragmentoTitulo.toLowerCase()),
        );
        if (encontrado) return encontrado;
      }
    }
    return undefined;
  }

  private generarSignatura(libro: InventoryBookItemDto): string {
    const dewey = libro.categoria?.toLowerCase().includes('software')
      ? '005.1'
      : libro.categoria?.toLowerCase().includes('literatura')
        ? '863.6'
        : '004.2';
    const cutter = (libro.autor || 'AUT').substring(0, 3).toUpperCase();
    const anio = libro.anioPublicacion ?? 2026;
    return `${dewey} ${cutter} ${anio}`;
  }

  guardarPrecioLibroLocal(
    precio: number,
    claves: {
      libroId?: string | null;
      isbn?: string | null;
      codigosInventario?: string[];
    },
  ): void {
    const valor = Number(precio);
    if (!Number.isFinite(valor) || valor <= 0) return;

    const montoNormalizado = Number(valor.toFixed(2));
    const actualizado: Record<string, number> = { ...this.preciosLibros() };

    if (claves.libroId?.trim()) {
      actualizado[`id:${claves.libroId.trim().toLowerCase()}`] = montoNormalizado;
    }
    if (claves.isbn?.trim()) {
      const isbnLimpio = claves.isbn.replace(/[-\s]/g, '').toLowerCase();
      if (isbnLimpio) {
        actualizado[`isbn:${isbnLimpio}`] = montoNormalizado;
      }
    }
    for (const codigo of claves.codigosInventario ?? []) {
      const limpio = codigo.trim().toUpperCase();
      if (limpio) {
        actualizado[`code:${limpio}`] = montoNormalizado;
      }
    }

    this.preciosLibros.set(actualizado);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CLAVE_STORAGE_PRECIOS_LIBROS, JSON.stringify(actualizado));
      }
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }

  obtenerPrecioLibroEstimado(ejemplar: {
    libroId: string;
    isbn?: string | null;
    codigoInventario: string;
  }): { precio: number; origen: 'REGISTRADO' | 'REFERENCIA' } {
    const mapa = this.preciosLibros();
    const claveCodigo = `code:${ejemplar.codigoInventario.trim().toUpperCase()}`;
    const claveLibroId = `id:${ejemplar.libroId.trim().toLowerCase()}`;
    const isbnLimpio = (ejemplar.isbn ?? '').replace(/[-\s]/g, '').toLowerCase();
    const claveIsbn = isbnLimpio ? `isbn:${isbnLimpio}` : '';

    const encontrado =
      mapa[claveCodigo] ?? mapa[claveLibroId] ?? (claveIsbn ? mapa[claveIsbn] : undefined);
    if (typeof encontrado === 'number' && Number.isFinite(encontrado) && encontrado > 0) {
      return { precio: encontrado, origen: 'REGISTRADO' };
    }

    const desdeCatalogoLocal = this.buscarPrecioEnCatalogoLocal(ejemplar);
    if (desdeCatalogoLocal !== null) {
      return { precio: desdeCatalogoLocal, origen: 'REGISTRADO' };
    }

    return { precio: PRECIO_LIBRO_DEFAULT, origen: 'REFERENCIA' };
  }

  private cargarPreciosLocales(): Record<string, number> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const crudo = localStorage.getItem(CLAVE_STORAGE_PRECIOS_LIBROS);
      if (!crudo) return {};
      const parseado: unknown = JSON.parse(crudo);
      if (parseado && typeof parseado === 'object') {
        return parseado as Record<string, number>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private buscarPrecioEnCatalogoLocal(ejemplar: {
    libroId: string;
    isbn?: string | null;
    codigoInventario: string;
  }): number | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const crudo = localStorage.getItem(CLAVE_STORAGE_CATALOGO_LOCAL);
      if (!crudo) return null;
      const lista: unknown = JSON.parse(crudo);
      if (!Array.isArray(lista)) return null;

      const isbnBuscado = (ejemplar.isbn ?? '').replace(/[-\s]/g, '').toLowerCase();
      const codigoBuscado = ejemplar.codigoInventario.trim().toUpperCase();

      for (const item of lista) {
        if (!item || typeof item !== 'object') continue;
        const registro = item as {
          isbn?: unknown;
          costoEstimado?: unknown;
          ejemplares?: unknown;
        };
        const costo = Number(registro.costoEstimado);
        if (!Number.isFinite(costo) || costo <= 0) continue;

        const isbnItem =
          typeof registro.isbn === 'string'
            ? registro.isbn.replace(/[-\s]/g, '').toLowerCase()
            : '';
        if (isbnBuscado && isbnItem === isbnBuscado) {
          return Number(costo.toFixed(2));
        }

        if (Array.isArray(registro.ejemplares)) {
          const coincideCodigo = registro.ejemplares.some((ej) => {
            if (!ej || typeof ej !== 'object') return false;
            const cod = (ej as { codigoInventario?: unknown }).codigoInventario;
            return typeof cod === 'string' && cod.trim().toUpperCase() === codigoBuscado;
          });
          if (coincideCodigo) {
            return Number(costo.toFixed(2));
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private cargarMultasLocales(): Record<string, number> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const crudo = localStorage.getItem(CLAVE_STORAGE_MULTAS_PRESTAMO);
      if (!crudo) return {};
      const parseado: unknown = JSON.parse(crudo);
      if (parseado && typeof parseado === 'object') {
        return parseado as Record<string, number>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private guardarMultaLocal(prestamoId: string, monto: number): void {
    const actualizado = {
      ...this.multasPorPrestamo(),
      [prestamoId]: Number(monto.toFixed(2)),
    };
    this.multasPorPrestamo.set(actualizado);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CLAVE_STORAGE_MULTAS_PRESTAMO, JSON.stringify(actualizado));
      }
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }
}
