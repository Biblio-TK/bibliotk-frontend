import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../core/api/api';
import { obtenerDetalleLibroCatalogo } from '../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import { obtenerMiCredencial } from '../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../core/api/models/mi-credencial-digital-response-dto';
import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';
import { mensajeDeError } from '../../core/services/api-error.util';
import { folioDe } from './ticket-autoprestamo';

export interface Elegibilidad {
  habilitado: boolean;
  motivo: string | null;
  enUso: number;
  maximo: number;
  disponibles: number;
}

export interface LibroEnBandeja {
  /** Código de ejemplar que se enviará al servidor. */
  identificador: string;
  titulo: string;
  autor: string;
  signatura: string | null;
  portadaUrl: string;
  /** `false` si solo se conoce el código y el servidor lo valida al confirmar. */
  verificado: boolean;
  libroId: string | null;
}

export interface FalloAutoprestamo {
  identificador: string;
  mensaje: string;
}

export interface TicketAutoprestamo {
  folio: string;
  emitido: string;
  prestamos: PrestamoDetalladoDto[];
  fallidos: FalloAutoprestamo[];
}

const ISBN = /^(97[89])?\d{9}[\dX]$/i;

/** Autopréstamo en kiosco o portal (Wireframe 15.A.4): el lector se presta libros a sí mismo. */
@Injectable({ providedIn: 'root' })
export class AutoprestamoService {
  private readonly api = inject(Api);

  readonly expediente = signal<MiCredencialDigitalResponseDto | null>(null);
  readonly cargando = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly bandeja = signal<LibroEnBandeja[]>([]);
  readonly confirmando = signal<boolean>(false);

  readonly elegibilidad = computed<Elegibilidad | null>(() => {
    const expediente = this.expediente();
    if (!expediente) {
      return null;
    }

    const circulacion = expediente.estadoCirculacion;
    const vencidos = circulacion.ejemplaresEnPosesion.filter((p) => p.urgencia === 'VENCIDO');
    const motivo = !expediente.credencialQr.estaActiva
      ? 'Tu credencial digital está inactiva. Acude al mostrador.'
      : circulacion.tieneMultasPendientes
        ? `Tienes un adeudo de ${moneda(circulacion.montoMultasTotal)}. Liquídalo en el mostrador.`
        : vencidos.length > 0
          ? `Tienes ${vencidos.length} préstamo(s) vencidos. Devuélvelos en el mostrador.`
          : circulacion.espaciosDisponibles <= 0
            ? 'Ya usas todo tu cupo de libros.'
            : null;

    return {
      habilitado: motivo === null,
      motivo,
      enUso: circulacion.prestamosActivos,
      maximo: circulacion.cupoMaximo,
      disponibles: Math.max(0, circulacion.espaciosDisponibles),
    };
  });

  readonly cupoRestante = computed(
    () => (this.elegibilidad()?.disponibles ?? 0) - this.bandeja().length,
  );

  async iniciar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    this.expediente.set(null);
    this.bandeja.set([]);
    try {
      this.expediente.set(await this.api.invoke(obtenerMiCredencial));
    } catch (error: unknown) {
      this.expediente.set(null);
      this.error.set(mensajeDeError(error, 'No fue posible validar tu credencial.'));
    } finally {
      this.cargando.set(false);
    }
  }

  async agregar(codigo: string): Promise<void> {
    const limpio = codigo.trim();
    if (!limpio) {
      throw new Error('Escanea o escribe el código del libro.');
    }

    const elegibilidad = this.elegibilidad();
    if (this.confirmando()) {
      throw new Error('Espera a que termine el registro de tus libros.');
    }
    if (!elegibilidad?.habilitado) {
      throw new Error(elegibilidad?.motivo ?? 'No fue posible validar tu credencial.');
    }
    if (this.cupoRestante() <= 0) {
      throw new Error('Llegaste al límite de tu cupo de libros.');
    }

    const item = ISBN.test(limpio.replace(/-/g, ''))
      ? await this.porIsbn(limpio.replace(/-/g, ''))
      : this.porCodigo(limpio.toUpperCase());

    if (this.bandeja().some((actual) => actual.identificador === item.identificador)) {
      throw new Error('Ese ejemplar ya está en tu bandeja.');
    }
    this.bandeja.update((actual) => [...actual, item]);
  }

  quitar(identificador: string): void {
    if (this.confirmando()) {
      return;
    }
    this.bandeja.update((actual) => actual.filter((item) => item.identificador !== identificador));
  }

  /** Crea un préstamo por libro. Devuelve `null` si ya hay una confirmación en curso. */
  async confirmar(): Promise<TicketAutoprestamo | null> {
    const expediente = this.expediente();
    if (this.confirmando() || !expediente || this.bandeja().length === 0) {
      return null;
    }

    this.confirmando.set(true);
    const prestamos: PrestamoDetalladoDto[] = [];
    const fallidos: FalloAutoprestamo[] = [];
    const enviados = this.bandeja();
    try {
      for (const item of enviados) {
        try {
          prestamos.push(
            await this.api.invoke(registrarPrestamo, {
              body: {
                identificadorUsuario: expediente.usuario.matriculaOIdentificador,
                identificadorEjemplar: item.identificador,
              },
            }),
          );
        } catch (error: unknown) {
          fallidos.push({
            identificador: item.identificador,
            mensaje: mensajeDeError(error, 'No fue posible registrar este libro.'),
          });
        }
      }

      await this.refrescarExpediente();
      const sinPrestar = new Set(fallidos.map((f) => f.identificador));
      this.bandeja.set(enviados.filter((item) => sinPrestar.has(item.identificador)));
      return {
        folio: folioDe(prestamos.map((p) => p.id)),
        emitido: new Date().toISOString(),
        prestamos,
        fallidos,
      };
    } finally {
      this.confirmando.set(false);
    }
  }

  private async refrescarExpediente(): Promise<void> {
    try {
      this.expediente.set(await this.api.invoke(obtenerMiCredencial));
    } catch {
      // Se conserva el último expediente; el cupo se corrige al recargar.
    }
  }

  private porCodigo(codigo: string): LibroEnBandeja {
    return {
      identificador: codigo,
      titulo: `Ejemplar ${codigo}`,
      autor: 'Se verifica al confirmar',
      signatura: null,
      portadaUrl: '',
      verificado: false,
      libroId: null,
    };
  }

  private async porIsbn(isbn: string): Promise<LibroEnBandeja> {
    const inventario = await this.api.invoke(getBooksInventory, {
      page: 1,
      limit: 5,
      search: isbn,
    });
    const libro = inventario.data.find((candidato) => candidato.isbn?.replace(/-/g, '') === isbn);
    if (!libro) {
      throw new Error('No encontramos ningún libro con ese ISBN.');
    }

    const detalle = await this.api.invoke(obtenerDetalleLibroCatalogo, { id: libro.id });
    const enBandeja = new Set(this.bandeja().map((item) => item.identificador));
    const ejemplar = detalle.ejemplares.find(
      (candidato) =>
        candidato.estado === 'DISPONIBLE' && !enBandeja.has(candidato.codigoInventario),
    );
    if (!ejemplar) {
      throw new Error(`No hay más ejemplares disponibles de «${detalle.titulo}».`);
    }

    return {
      identificador: ejemplar.codigoInventario,
      titulo: detalle.titulo,
      autor: detalle.autores.map((autor) => autor.nombreCompleto).join(', ') || libro.autor,
      signatura: ejemplar.signaturaTopografica,
      portadaUrl: detalle.portadaUrl,
      verificado: true,
      libroId: detalle.id,
    };
  }
}

function moneda(valor: number): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(valor);
}
