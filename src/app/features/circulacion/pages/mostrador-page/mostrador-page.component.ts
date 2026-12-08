import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import type { PrestamoDetalladoDto } from '../../../../core/api/models/prestamo-detallado-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { esCancelacionMfa } from '../../../../core/services/api-error.util';
import { BarcodeScannerModalComponent } from '../../../catalogacion/components/barcode-scanner-modal/barcode-scanner-modal.component';
import { COSTO_MAXIMO_LIBRO } from '../../../catalogacion/services/book-metadata.service';
import { BookCoverFallbackDirective } from '../../../../shared/directives/book-cover-fallback.directive';
import {
  type EjemplarEnColaMostrador,
  type EjemplarEnTallerMostrador,
  type FiltroEstadoAuditoria,
  type LectorValidadoMostrador,
  MostradorCirculacionService,
} from '../../services/mostrador-circulacion.service';
import { ArchivoUrlPipe } from '../../../../shared/pipes/archivo-url.pipe';
import { obtenerMotivoNoRenovable } from '../../../../shared/utils/prestamo-renovacion.util';

export type ModoMostrador = 'PRESTAMO' | 'DEVOLUCION' | 'TALLER';
export type ModalidadPrestamo = 'DOMICILIO' | 'SALA' | 'FIN_SEMANA';
export type EstadoDestinoDevolucion = 'DISPONIBLE' | 'EN_REPARACION' | 'EXTRAVIADO' | 'BAJA';

export interface ItemCatalogoDano {
  id: string;
  etiqueta: string;
  detalle: string;
  porcentaje: number;
  estadoSugerido: EstadoDestinoDevolucion;
}

const CATALOGO_DANOS_EJEMPLAR: readonly ItemCatalogoDano[] = [
  {
    id: 'tapa_rayada',
    etiqueta: 'Tapa o portada rayada',
    detalle: 'Rayones, raspaduras o desgaste superficial en cubierta',
    porcentaje: 5,
    estadoSugerido: 'EN_REPARACION',
  },
  {
    id: 'hojas_subrayadas',
    etiqueta: 'Hojas subrayadas o rayadas',
    detalle: 'Anotaciones con pluma, plumón o lápiz en texto',
    porcentaje: 10,
    estadoSugerido: 'EN_REPARACION',
  },
  {
    id: 'esquinas_dobladas',
    etiqueta: 'Esquinas dobladas / pliegues',
    detalle: 'Dobleces severos en portada, contraportada o páginas',
    porcentaje: 10,
    estadoSugerido: 'EN_REPARACION',
  },
  {
    id: 'lomo_danado',
    etiqueta: 'Lomo desprendido o dañado',
    detalle: 'Requiere reencuadernación o pegado de lomo',
    porcentaje: 20,
    estadoSugerido: 'EN_REPARACION',
  },
  {
    id: 'hojas_rotas',
    etiqueta: 'Hojas rotas o faltantes',
    detalle: 'Desgarros en páginas o pérdida parcial de hojas',
    porcentaje: 25,
    estadoSugerido: 'EN_REPARACION',
  },
  {
    id: 'humedad_manchas',
    etiqueta: 'Manchas de líquido / humedad',
    detalle: 'Daño por agua, café u hongos en hojas o cubierta',
    porcentaje: 35,
    estadoSugerido: 'EN_REPARACION',
  },
  {
    id: 'dano_irreparable',
    etiqueta: 'Daño irreparable / Reposición total',
    detalle: 'Ejemplar inutilizable; cobro del 100% del libro',
    porcentaje: 100,
    estadoSugerido: 'BAJA',
  },
];

const DIAS_POR_MODALIDAD: Record<ModalidadPrestamo, number> = {
  DOMICILIO: 14,
  SALA: 1,
  FIN_SEMANA: 3,
};

const MESES_CORTOS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const MESES_LARGOS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

@Component({
  selector: 'app-mostrador-page',
  standalone: true,
  imports: [
    FormsModule,
    DialogModule,
    BarcodeScannerModalComponent,
    ArchivoUrlPipe,
    BookCoverFallbackDirective,
  ],
  templateUrl: './mostrador-page.component.html',
  styles: [
    `
      @keyframes pasoEntrada {
        from {
          opacity: 0;
          transform: translateY(10px) scale(0.99);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      .paso-entrada {
        animation: pasoEntrada 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }

      @media (prefers-reduced-motion: reduce) {
        .paso-entrada {
          animation: none;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MostradorPageComponent implements OnInit {
  protected readonly mostrador = inject(MostradorCirculacionService);
  protected readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);

  private readonly inputLectorRef = viewChild<ElementRef<HTMLInputElement>>('inputLector');
  private readonly inputEjemplarRef = viewChild<ElementRef<HTMLInputElement>>('inputEjemplar');
  private readonly inputDevolucionRef = viewChild<ElementRef<HTMLInputElement>>('inputDevolucion');

  // Modo operativo del mostrador
  protected readonly modo = signal<ModoMostrador>('PRESTAMO');

  // Paso 1: Identificación del usuario
  protected readonly identificadorLectorInput = signal<string>('');
  protected readonly validandoLector = signal<boolean>(false);
  protected readonly errorLector = signal<string | null>(null);
  protected readonly lectorValidado = signal<LectorValidadoMostrador | null>(null);
  protected readonly mostrarHistorialModal = signal<boolean>(false);

  // Paso 2: Escaneo y cola de ejemplares
  protected readonly codigoEjemplarInput = signal<string>('');
  protected readonly agregandoEjemplar = signal<boolean>(false);
  protected readonly colaEjemplares = signal<EjemplarEnColaMostrador[]>([]);
  protected readonly modalidadPrestamo = signal<ModalidadPrestamo>('DOMICILIO');
  protected readonly diasPrestamoPersonalizados = signal<number>(14);
  protected readonly plazoModificadoManualmente = signal<boolean>(false);
  protected readonly imprimirComprobante = signal<boolean>(true);
  protected readonly procesandoPrestamo = signal<boolean>(false);

  // Comprobante digital tras despacho
  protected readonly mostrarComprobanteModal = signal<boolean>(false);
  protected readonly ultimosPrestamosDespachados = signal<PrestamoDetalladoDto[]>([]);

  // Modo Devolución Rápida
  protected readonly catalogoDanos = CATALOGO_DANOS_EJEMPLAR;
  protected readonly terminoBusquedaDevolucion = signal<string>('');
  protected readonly buscandoDevolucion = signal<boolean>(false);
  protected readonly candidatosDevolucion = signal<PrestamoDetalladoDto[]>([]);
  protected readonly prestamoSeleccionadoDevolucion = signal<PrestamoDetalladoDto | null>(null);
  protected readonly devueltoConDanos = signal<boolean>(false);
  protected readonly estadoEjemplarDestino = signal<EstadoDestinoDevolucion>('DISPONIBLE');
  protected readonly precioLibroDevolucion = signal<number>(450);
  protected readonly origenPrecioLibro = signal<'REGISTRADO' | 'REFERENCIA'>('REFERENCIA');
  protected readonly precioMaximoLibro = COSTO_MAXIMO_LIBRO;
  protected readonly errorPrecioLibro = signal<string | null>(null);
  protected readonly danosSeleccionadosIds = signal<string[]>([]);
  protected readonly montoMultaDano = signal<number>(0);
  protected readonly notasDevolucion = signal<string>('');
  protected readonly procesandoDevolucion = signal<boolean>(false);
  protected readonly procesandoRenovacionId = signal<string | null>(null);

  // Modo Taller / Reingreso a Estantería
  protected readonly filtroTallerInput = signal<string>('');
  protected readonly ejemplarTallerSeleccionado = signal<EjemplarEnTallerMostrador | null>(null);
  protected readonly estadoReingresoTaller = signal<'DISPONIBLE' | 'EN_REPARACION' | 'BAJA'>(
    'DISPONIBLE',
  );
  protected readonly pasilloReingresoTaller = signal<string>('');
  protected readonly estanteReingresoTaller = signal<string>('');
  protected readonly notasReingresoTaller = signal<string>('');
  protected readonly procesandoReingreso = signal<boolean>(false);

  // Escáner óptico modal (para lector QR o ejemplar barcode)
  protected readonly objetivoEscaner = signal<'LECTOR' | 'EJEMPLAR' | 'DEVOLUCION' | null>(null);

  // Menú de filtro en tabla de auditoría
  protected readonly menuFiltroAbierto = signal<boolean>(false);

  protected readonly prestamosVencidosLectorCount = computed(() => {
    const lector = this.lectorValidado();
    if (!lector) return 0;
    return lector.prestamosVigentes.filter(
      (p) => p.estado === 'VENCIDO' || p.estatusVigencia === 'VENCIDO',
    ).length;
  });

  protected readonly cupoOcupadoActual = computed(() => {
    const lector = this.lectorValidado();
    return lector ? lector.prestamosVigentes.length : 0;
  });

  protected readonly cuposDisponiblesHoy = computed(() => {
    const lector = this.lectorValidado();
    if (!lector) return 0;
    return Math.max(
      0,
      lector.limiteLibros - lector.prestamosVigentes.length - this.colaEjemplares().length,
    );
  });

  protected readonly porcentajeCupoLector = computed(() => {
    const lector = this.lectorValidado();
    if (!lector || lector.limiteLibros <= 0) return 0;
    const total = lector.prestamosVigentes.length + this.colaEjemplares().length;
    return Math.min(100, Math.round((total / lector.limiteLibros) * 100));
  });

  protected readonly motivoRestriccionLector = computed<string | null>(() => {
    const lector = this.lectorValidado();
    if (!lector) return null;
    if (lector.estado !== 'ACTIVO') {
      return `La cuenta del lector no está activa (estado: ${lector.estado}).`;
    }
    if (!lector.credencialActiva) {
      return 'La credencial digital QR del lector se encuentra revocada o inactiva.';
    }
    if (lector.conMora || lector.montoMora > 0) {
      return `El lector presenta adeudo por multas pendientes ($${lector.montoMora.toFixed(2)} MXN).`;
    }
    if (this.prestamosVencidosLectorCount() > 0) {
      return `El lector tiene ${this.prestamosVencidosLectorCount()} préstamo(s) vencido(s) sin devolver.`;
    }
    if (lector.prestamosVigentes.length >= lector.limiteLibros) {
      return `El lector alcanzó su límite máximo de ${lector.limiteLibros} préstamos simultáneos.`;
    }
    return null;
  });

  protected readonly lectorCalificado = computed(
    () => this.lectorValidado() !== null && this.motivoRestriccionLector() === null,
  );

  protected readonly capacidadRestanteSesion = computed(() => {
    const lector = this.lectorValidado();
    const maxLector = lector ? lector.limiteLibros - lector.prestamosVigentes.length : 3;
    return Math.max(0, maxLector - this.colaEjemplares().length);
  });

  protected readonly diasModalidadSeleccionada = computed(() => {
    const dias = this.diasPrestamoPersonalizados();
    return Number.isFinite(dias) && dias >= 1 ? Math.min(60, Math.trunc(dias)) : 14;
  });

  protected readonly fechaEntregaEstimada = computed(() => {
    const dias = this.diasModalidadSeleccionada();
    return new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  });

  protected readonly fechaEntregaCorta = computed(() => {
    const f = this.fechaEntregaEstimada();
    const dia = String(f.getDate()).padStart(2, '0');
    const mes = MESES_CORTOS[f.getMonth()];
    return `${dia} ${mes} ${f.getFullYear()}`;
  });

  protected readonly fechaEntregaLarga = computed(() => {
    const f = this.fechaEntregaEstimada();
    const diaSemana = DIAS_SEMANA[f.getDay()];
    const dia = String(f.getDate()).padStart(2, '0');
    const mes = MESES_LARGOS[f.getMonth()];
    return `${diaSemana}, ${dia} de ${mes} de ${f.getFullYear()}`;
  });

  protected readonly puedeConfirmarPrestamo = computed(
    () => this.lectorCalificado() && this.colaEjemplares().length > 0 && !this.procesandoPrestamo(),
  );

  protected readonly multaRetrasoEstimadaDevolucion = computed(() => {
    const p = this.prestamoSeleccionadoDevolucion();
    if (!p || p.diasRetraso <= 0) return 0;
    return p.diasRetraso * 15;
  });

  protected readonly porcentajeDanoTotal = computed(() => {
    const seleccionados = new Set(this.danosSeleccionadosIds());
    if (seleccionados.size === 0) return 0;
    const suma = CATALOGO_DANOS_EJEMPLAR.reduce(
      (acc, item) => (seleccionados.has(item.id) ? acc + item.porcentaje : acc),
      0,
    );
    return Math.min(100, suma);
  });

  protected readonly cargoDanoCalculado = computed(() => {
    const precio = Math.max(0, Number(this.precioLibroDevolucion()) || 0);
    return Number(((precio * this.porcentajeDanoTotal()) / 100).toFixed(2));
  });

  protected readonly totalMultasDevolucion = computed(() => {
    const mora = this.multaRetrasoEstimadaDevolucion();
    const dano = this.devueltoConDanos() ? Math.max(0, Number(this.montoMultaDano()) || 0) : 0;
    return Number((mora + dano).toFixed(2));
  });

  protected readonly ejemplaresTallerFiltrados = computed(() => {
    const termino = this.filtroTallerInput().trim().toLowerCase();
    const lista = this.mostrador.ejemplaresEnTaller();
    if (!termino) return lista;
    return lista.filter(
      (item) =>
        item.titulo.toLowerCase().includes(termino) ||
        item.codigoInventario.toLowerCase().includes(termino) ||
        item.ultimoLector.toLowerCase().includes(termino) ||
        item.estado.toLowerCase().includes(termino),
    );
  });

  protected readonly nombreResponsableMostrador = computed(() => {
    const u = this.authService.currentUser();
    if (!u) return 'R. Méndez';
    const inicialNombre = u.nombre ? `${u.nombre.charAt(0)}.` : '';
    const primerApellido = (u.apellidos || '').split(' ')[0] || u.nombre;
    return `${inicialNombre} ${primerApellido}`.trim();
  });

  protected readonly paginasTabla = computed<number[]>(() => {
    const total = this.mostrador.totalPaginas();
    const actual = this.mostrador.pagina();
    const inicio = Math.max(1, actual - 2);
    const fin = Math.min(total, inicio + 4);
    const resultado: number[] = [];
    for (let i = inicio; i <= fin; i += 1) {
      resultado.push(i);
    }
    return resultado;
  });

  ngOnInit(): void {
    void this.mostrador.cargarTodo();
  }

  protected cambiarModo(nuevoModo: ModoMostrador): void {
    this.modo.set(nuevoModo);
    if (nuevoModo === 'DEVOLUCION') {
      void this.buscarPrestamosParaDevolucion();
      setTimeout(() => this.inputDevolucionRef()?.nativeElement.focus(), 50);
    } else if (nuevoModo === 'TALLER') {
      void this.mostrador.cargarEjemplaresEnTaller();
    } else {
      setTimeout(() => this.inputLectorRef()?.nativeElement.focus(), 50);
    }
  }

  protected async validarLector(): Promise<void> {
    const identificador = this.identificadorLectorInput().trim();
    if (!identificador) {
      this.errorLector.set('Ingrese una matrícula, correo o escanee el código QR del carnet.');
      return;
    }

    this.validandoLector.set(true);
    this.errorLector.set(null);

    try {
      const lector = await this.mostrador.validarLectorMostrador(identificador);
      this.lectorValidado.set(lector);
      if (!this.plazoModificadoManualmente() && this.modalidadPrestamo() === 'DOMICILIO') {
        this.diasPrestamoPersonalizados.set(lector.diasPrestamo || 14);
      }
      this.messageService.add(
        lector.pendienteValidacion
          ? {
              severity: 'warn',
              summary: 'Lector sin validar (modo offline)',
              detail:
                'Sin conexión: el préstamo se guardará en la cola local y el servidor validará al lector al sincronizar.',
              life: 6000,
            }
          : {
              severity: 'success',
              summary: 'Lector Validado',
              detail: `${lector.nombreCompleto} (${lector.matriculaOIdentificador}) identificado en mostrador.`,
            },
      );
      setTimeout(() => this.inputEjemplarRef()?.nativeElement.focus(), 140);
    } catch (error: unknown) {
      const msg = this.mostrador.mensajeDeError(error);
      this.errorLector.set(msg);
      this.lectorValidado.set(null);
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo validar al lector',
        detail: msg,
      });
    } finally {
      this.validandoLector.set(false);
    }
  }

  protected async agregarEjemplarACola(): Promise<void> {
    const codigo = this.codigoEjemplarInput().trim();
    if (!codigo) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Código Requerido',
        detail: 'Escanee o ingrese el código de inventario o ISBN del ejemplar.',
      });
      return;
    }

    if (this.capacidadRestanteSesion() <= 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Cupo Alcanzado',
        detail: 'Se ha alcanzado el límite de ejemplares permitidos para esta sesión.',
      });
      return;
    }

    const yaEnCola = this.colaEjemplares().some(
      (item) =>
        item.identificadorCaptura.toLowerCase() === codigo.toLowerCase() ||
        item.codigoInventario.toLowerCase() === codigo.toLowerCase(),
    );

    if (yaEnCola) {
      this.messageService.add({
        severity: 'info',
        summary: 'Ejemplar ya escaneado',
        detail: `El código "${codigo.toUpperCase()}" ya se encuentra en la lista de despacho.`,
      });
      return;
    }

    this.agregandoEjemplar.set(true);
    try {
      const ejemplar = await this.mostrador.resolverEjemplarParaCola(codigo);
      this.colaEjemplares.update((actual) => [...actual, ejemplar]);
      this.codigoEjemplarInput.set('');
      this.messageService.add({
        severity: 'success',
        summary: 'Ejemplar Agregado',
        detail: `"${ejemplar.titulo}" agregado a la transacción.`,
      });
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error al escanear ejemplar',
        detail: this.mostrador.mensajeDeError(error),
      });
    } finally {
      this.agregandoEjemplar.set(false);
    }
  }

  protected seleccionarModalidadPrestamo(modalidad: ModalidadPrestamo): void {
    this.modalidadPrestamo.set(modalidad);
    this.plazoModificadoManualmente.set(true);
    if (modalidad === 'DOMICILIO') {
      const lector = this.lectorValidado();
      this.diasPrestamoPersonalizados.set(lector?.diasPrestamo || DIAS_POR_MODALIDAD.DOMICILIO);
    } else {
      this.diasPrestamoPersonalizados.set(DIAS_POR_MODALIDAD[modalidad]);
    }
  }

  protected cambiarDiasPrestamo(dias: number): void {
    const limpio = Number.isFinite(dias) ? Math.min(60, Math.max(1, Math.trunc(dias))) : 1;
    this.plazoModificadoManualmente.set(true);
    this.diasPrestamoPersonalizados.set(limpio);
    if (limpio === 1) {
      this.modalidadPrestamo.set('SALA');
    } else if (limpio === 3) {
      this.modalidadPrestamo.set('FIN_SEMANA');
    } else {
      this.modalidadPrestamo.set('DOMICILIO');
    }
  }

  protected quitarEjemplarDeCola(uidCola: string): void {
    this.colaEjemplares.update((actual) => actual.filter((item) => item.uidCola !== uidCola));
  }

  protected async confirmarPrestamo(): Promise<void> {
    const lector = this.lectorValidado();
    const cola = this.colaEjemplares();

    if (!lector || cola.length === 0 || !this.lectorCalificado()) {
      return;
    }

    this.procesandoPrestamo.set(true);
    try {
      const despachados = await this.mostrador.confirmarDespachoPrestamos(
        lector,
        cola,
        this.diasModalidadSeleccionada(),
      );

      this.ultimosPrestamosDespachados.set(despachados);
      this.colaEjemplares.set([]);

      const guardadoOffline = despachados.some((prestamo) => prestamo.creadoOffline);

      try {
        const lectorActualizado = await this.mostrador.validarLectorMostrador(
          lector.matriculaOIdentificador,
        );
        this.lectorValidado.set(lectorActualizado);
      } catch {
        // Sin red se conserva la última información validada del lector.
      }

      this.messageService.add({
        severity: 'success',
        summary: guardadoOffline ? 'Préstamo en Buffer Local' : 'Préstamo Confirmado',
        detail: guardadoOffline
          ? `Se encolaron ${despachados.length} ejemplar(es) en IndexedDB. Se sincronizarán automáticamente al volver la red.`
          : `Se registraron ${despachados.length} ejemplar(es) a nombre de ${lector.nombreCompleto}.`,
        life: 5000,
      });

      if (this.imprimirComprobante()) {
        this.mostrarComprobanteModal.set(true);
      }
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo confirmar el préstamo',
        detail: this.mostrador.mensajeDeError(error),
        life: 6000,
      });
    } finally {
      this.procesandoPrestamo.set(false);
    }
  }

  protected limpiarVentanilla(): void {
    this.identificadorLectorInput.set('');
    this.errorLector.set(null);
    this.lectorValidado.set(null);
    this.codigoEjemplarInput.set('');
    this.colaEjemplares.set([]);
    this.modalidadPrestamo.set('DOMICILIO');
    this.diasPrestamoPersonalizados.set(14);
    this.plazoModificadoManualmente.set(false);
    this.prestamoSeleccionadoDevolucion.set(null);
    this.devueltoConDanos.set(false);
    this.estadoEjemplarDestino.set('DISPONIBLE');
    this.precioLibroDevolucion.set(450);
    this.origenPrecioLibro.set('REFERENCIA');
    this.errorPrecioLibro.set(null);
    this.danosSeleccionadosIds.set([]);
    this.montoMultaDano.set(0);
    this.notasDevolucion.set('');
    this.messageService.add({
      severity: 'info',
      summary: 'Ventanilla Reiniciada',
      detail: 'Se limpiaron los datos de la estación de mostrador.',
    });
  }

  protected async buscarPrestamosParaDevolucion(): Promise<void> {
    this.buscandoDevolucion.set(true);
    try {
      const activos = await this.mostrador.buscarPrestamoActivoParaDevolucion(
        this.terminoBusquedaDevolucion(),
      );
      this.candidatosDevolucion.set(activos);

      if (activos.length === 1) {
        this.seleccionarPrestamoParaDevolucion(activos[0]);
      }
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error al buscar préstamos activos',
        detail: this.mostrador.mensajeDeError(error),
      });
    } finally {
      this.buscandoDevolucion.set(false);
    }
  }

  protected seleccionarPrestamoParaDevolucion(prestamo: PrestamoDetalladoDto): void {
    const precioInfo = this.mostrador.obtenerPrecioLibroEstimado(prestamo.ejemplar);
    this.modo.set('DEVOLUCION');
    this.prestamoSeleccionadoDevolucion.set(prestamo);
    this.devueltoConDanos.set(false);
    this.estadoEjemplarDestino.set('DISPONIBLE');
    this.precioLibroDevolucion.set(precioInfo.precio);
    this.origenPrecioLibro.set(precioInfo.origen);
    this.errorPrecioLibro.set(null);
    this.danosSeleccionadosIds.set([]);
    this.montoMultaDano.set(0);
    this.notasDevolucion.set('');
  }

  protected alCambiarDanosFisicos(conDanos: boolean): void {
    this.devueltoConDanos.set(conDanos);
    this.estadoEjemplarDestino.set(conDanos ? 'EN_REPARACION' : 'DISPONIBLE');
    if (!conDanos) {
      this.danosSeleccionadosIds.set([]);
      this.montoMultaDano.set(0);
    }
  }

  protected danoSeleccionado(id: string): boolean {
    return this.danosSeleccionadosIds().includes(id);
  }

  protected calcularImporteItemDano(porcentaje: number): number {
    const precio = Math.max(0, Number(this.precioLibroDevolucion()) || 0);
    return Number(((precio * porcentaje) / 100).toFixed(2));
  }

  protected toggleDanoCatalogo(item: ItemCatalogoDano): void {
    const actuales = this.danosSeleccionadosIds();
    const yaEstaba = actuales.includes(item.id);
    let siguientes: string[];

    if (item.id === 'dano_irreparable') {
      siguientes = yaEstaba ? [] : ['dano_irreparable'];
      this.estadoEjemplarDestino.set(yaEstaba ? 'EN_REPARACION' : 'BAJA');
    } else {
      const sinIrreparable = actuales.filter((id) => id !== 'dano_irreparable');
      siguientes = yaEstaba
        ? sinIrreparable.filter((id) => id !== item.id)
        : [...sinIrreparable, item.id];
      if (this.estadoEjemplarDestino() === 'BAJA') {
        this.estadoEjemplarDestino.set('EN_REPARACION');
      }
    }

    this.danosSeleccionadosIds.set(siguientes);
    this.recalcularCargoYNotasDano();
  }

  protected alCambiarPrecioLibro(valor: number | string | null): void {
    const numero = Number(valor);
    const vacio = valor === null || String(valor).trim() === '';
    const fueraDeRango =
      !vacio && (!Number.isFinite(numero) || numero < 0 || numero > COSTO_MAXIMO_LIBRO);
    const acotado = Number.isFinite(numero) ? Math.min(COSTO_MAXIMO_LIBRO, Math.max(0, numero)) : 0;
    const precio = vacio ? 0 : Math.round(acotado * 100) / 100;

    this.errorPrecioLibro.set(
      fueraDeRango
        ? 'El precio debe estar entre $0.00 y $50,000.00 MXN; se ajustó al límite.'
        : null,
    );
    this.precioLibroDevolucion.set(precio);
    this.origenPrecioLibro.set('REGISTRADO');

    const prestamo = this.prestamoSeleccionadoDevolucion();
    if (prestamo && precio > 0 && !fueraDeRango) {
      this.mostrador.guardarPrecioLibroLocal(precio, {
        libroId: prestamo.ejemplar.libroId,
        isbn: prestamo.ejemplar.isbn,
        codigosInventario: [prestamo.ejemplar.codigoInventario],
      });
    }

    if (this.danosSeleccionadosIds().length > 0) {
      this.recalcularCargoYNotasDano();
    }
  }

  private recalcularCargoYNotasDano(): void {
    const seleccionados = CATALOGO_DANOS_EJEMPLAR.filter((item) =>
      this.danosSeleccionadosIds().includes(item.id),
    );
    const totalPorcentaje = this.porcentajeDanoTotal();
    const cargo = this.cargoDanoCalculado();
    const precio = Math.max(0, Number(this.precioLibroDevolucion()) || 0);

    this.montoMultaDano.set(cargo);

    if (seleccionados.length === 0) {
      if (this.notasDevolucion().startsWith('Daños detectados:')) {
        this.notasDevolucion.set('');
      }
      return;
    }

    const listado = seleccionados
      .map((item) => `${item.etiqueta} (${item.porcentaje}%)`)
      .join(', ');
    this.notasDevolucion.set(
      `Daños detectados: ${listado} · Cargo: ${totalPorcentaje}% sobre valor del libro ($${precio.toFixed(2)} MXN).`,
    );
  }

  protected async confirmarDevolucion(): Promise<void> {
    const prestamo = this.prestamoSeleccionadoDevolucion();
    if (!prestamo) return;

    if (this.devueltoConDanos() && !this.notasDevolucion().trim()) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Nota de Daño Requerida',
        detail: 'Debe detallar el daño físico detectado en las notas de devolución.',
      });
      return;
    }

    this.procesandoDevolucion.set(true);
    try {
      const resultado = await this.mostrador.registrarDevolucion(
        prestamo.id,
        {
          devueltoConDanos: this.devueltoConDanos(),
          estadoEjemplarDestino: this.estadoEjemplarDestino(),
          notasDevolucion: this.notasDevolucion().trim() || undefined,
          montoMultaDano: this.devueltoConDanos() ? this.montoMultaDano() : undefined,
        },
        prestamo,
      );

      this.messageService.add({
        severity: resultado.multasGeneradas.length > 0 ? 'warn' : 'success',
        summary: resultado.mensajeResumen.includes('IndexedDB')
          ? 'Devolución en Buffer Local'
          : 'Devolución Procesada en Mostrador',
        detail: resultado.mensajeResumen,
        life: 6000,
      });

      this.prestamoSeleccionadoDevolucion.set(null);

      try {
        await this.buscarPrestamosParaDevolucion();
      } catch {
        this.candidatosDevolucion.set([]);
      }

      const lectorActual = this.lectorValidado();
      if (lectorActual && lectorActual.id === prestamo.lector.id) {
        try {
          const actualizado = await this.mostrador.validarLectorMostrador(
            lectorActual.matriculaOIdentificador,
          );
          this.lectorValidado.set(actualizado);
        } catch {
          // Sin red se conserva la última información validada del lector.
        }
      }
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo procesar la devolución',
        detail: this.mostrador.mensajeDeError(error),
      });
    } finally {
      this.procesandoDevolucion.set(false);
    }
  }

  protected motivoNoRenovable(prestamo: PrestamoDetalladoDto): string | null {
    const lector = this.lectorValidado();
    const tieneAdeudos = lector && lector.id === prestamo.lector.id ? lector.conMora : false;
    return obtenerMotivoNoRenovable(prestamo, { tieneAdeudos });
  }

  protected async renovarPrestamoDirecto(prestamo: PrestamoDetalladoDto): Promise<void> {
    if (this.procesandoRenovacionId() || this.motivoNoRenovable(prestamo) !== null) {
      return;
    }

    this.procesandoRenovacionId.set(prestamo.id);
    try {
      const renovado = await this.mostrador.renovarPrestamo(prestamo.id);
      this.messageService.add({
        severity: 'success',
        summary: 'Préstamo Renovado',
        detail:
          renovado.renovacionesDisponibles > 0
            ? `Se extendió la fecha límite de "${renovado.ejemplar.titulo}" (${renovado.renovacionesDisponibles} renovación(es) restante(s)).`
            : `Se extendió la fecha límite de "${renovado.ejemplar.titulo}". Ya se utilizó su única renovación.`,
      });

      const lectorActual = this.lectorValidado();
      if (lectorActual && lectorActual.id === prestamo.lector.id) {
        const actualizado = await this.mostrador.validarLectorMostrador(
          lectorActual.matriculaOIdentificador,
        );
        this.lectorValidado.set(actualizado);
      }

      this.candidatosDevolucion.update((lista) =>
        lista.map((item) => (item.id === renovado.id ? renovado : item)),
      );

      if (this.prestamoSeleccionadoDevolucion()?.id === prestamo.id) {
        this.prestamoSeleccionadoDevolucion.set(renovado);
      }
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No fue posible renovar',
        detail: this.mostrador.mensajeDeError(error),
      });
    } finally {
      this.procesandoRenovacionId.set(null);
    }
  }

  protected abrirEscaner(objetivo: 'LECTOR' | 'EJEMPLAR' | 'DEVOLUCION'): void {
    this.objetivoEscaner.set(objetivo);
  }

  protected alEscanearCodigo(codigo: string): void {
    const destino = this.objetivoEscaner();
    this.objetivoEscaner.set(null);

    if (destino === 'LECTOR') {
      this.identificadorLectorInput.set(codigo);
      void this.validarLector();
    } else if (destino === 'EJEMPLAR') {
      this.codigoEjemplarInput.set(codigo);
      void this.agregarEjemplarACola();
    } else if (destino === 'DEVOLUCION') {
      this.terminoBusquedaDevolucion.set(codigo);
      void this.buscarPrestamosParaDevolucion();
    }
  }

  protected seleccionarFiltroAuditoria(filtro: FiltroEstadoAuditoria): void {
    this.menuFiltroAbierto.set(false);
    void this.mostrador.cambiarFiltroEstado(filtro);
  }

  protected seleccionarEjemplarParaReingreso(item: EjemplarEnTallerMostrador): void {
    this.modo.set('TALLER');
    this.ejemplarTallerSeleccionado.set(item);
    this.estadoReingresoTaller.set('DISPONIBLE');
    this.pasilloReingresoTaller.set(item.pasillo);
    this.estanteReingresoTaller.set(item.estante);
    this.notasReingresoTaller.set('Reparación concluida y ejemplar verificado para préstamo.');
  }

  protected abrirReingresoDesdeMovimiento(mov: PrestamoDetalladoDto): void {
    const estado = mov.ejemplar.estado;
    const estadoTaller: 'EN_REPARACION' | 'EXTRAVIADO' | 'BAJA' =
      estado === 'EXTRAVIADO' || estado === 'BAJA' ? estado : 'EN_REPARACION';

    this.seleccionarEjemplarParaReingreso({
      ejemplarId: mov.ejemplar.id,
      codigoInventario: mov.ejemplar.codigoInventario,
      titulo: mov.ejemplar.titulo,
      autor: mov.ejemplar.autor,
      isbn: mov.ejemplar.isbn,
      pasillo: mov.ejemplar.pasillo,
      estante: mov.ejemplar.estante,
      estado: estadoTaller,
      notasIncidente: mov.notasDevolucion,
      fechaIncidente: mov.fechaDevolucionReal ?? mov.fechaPrestamo,
      ultimoLector: mov.lector.nombreCompleto,
      matriculaLector: mov.lector.matriculaOIdentificador,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected async confirmarReingresoAEstante(): Promise<void> {
    const seleccionado = this.ejemplarTallerSeleccionado();
    if (!seleccionado) return;

    this.procesandoReingreso.set(true);
    try {
      const estadoDestino = this.estadoReingresoTaller();
      await this.mostrador.reingresarEjemplarAEstante({
        ejemplarId: seleccionado.ejemplarId,
        estado: estadoDestino,
        pasillo: this.pasilloReingresoTaller(),
        estante: this.estanteReingresoTaller(),
        observacionesCondicion: this.notasReingresoTaller(),
      });

      this.messageService.add({
        severity: 'success',
        summary:
          estadoDestino === 'DISPONIBLE'
            ? 'Ejemplar Reingresado a Estante'
            : 'Estado de Ejemplar Actualizado',
        detail:
          estadoDestino === 'DISPONIBLE'
            ? `"${seleccionado.titulo}" (${seleccionado.codigoInventario}) ya está DISPONIBLE en ${this.pasilloReingresoTaller()} · ${this.estanteReingresoTaller()}.`
            : `"${seleccionado.titulo}" (${seleccionado.codigoInventario}) cambió a estado ${estadoDestino}.`,
        life: 5500,
      });

      this.ejemplarTallerSeleccionado.set(null);
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo actualizar el ejemplar',
        detail: this.mostrador.mensajeDeError(error),
      });
    } finally {
      this.procesandoReingreso.set(false);
    }
  }

  protected exportarTurno(): void {
    void this.mostrador.exportarTurnoCsv();
  }

  protected imprimirReciboActual(): void {
    window.print();
  }

  protected obtenerMontoMulta(mov: PrestamoDetalladoDto): number {
    return this.mostrador.obtenerMontoMultaPrestamo(mov);
  }

  protected formatearHora(iso: string): string {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return '--:--:--';
    return fecha.toTimeString().slice(0, 8);
  }

  protected formatearFechaCorta(iso: string): string {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return '—';
    const d = String(fecha.getDate()).padStart(2, '0');
    const m = MESES_CORTOS[fecha.getMonth()];
    return `${d} ${m} ${fecha.getFullYear()}`;
  }
}
