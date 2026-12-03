import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../core/api/api';
import { previsualizarEjemplarPrestamo } from '../../core/api/fn/prestamos/previsualizar-ejemplar-prestamo';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import { obtenerMiCredencial } from '../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../core/api/models/mi-credencial-digital-response-dto';
import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';
import type { PreviewEjemplarPrestamoDto } from '../../core/api/models/preview-ejemplar-prestamo-dto';
import { mensajeDeError } from '../../core/services/api-error.util';
import { folioDe } from './ticket-autoprestamo';

export interface Elegibilidad {
  habilitado: boolean;
  motivo: string | null;
  enUso: number;
  maximo: number;
  disponibles: number;
}

/** Ejemplar que el servidor ya verificó como existente y disponible. */
export interface LibroEnBandeja {
  /** Código de inventario que se enviará al registrar el préstamo. */
  identificador: string;
  titulo: string;
  autor: string;
  signatura: string | null;
  ubicacion: string | null;
  portadaUrl: string;
  libroId: string;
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

    const sinGuiones = limpio.replace(/[-\s]/g, '');
    const esIsbn = ISBN.test(sinGuiones);
    const item = aBandeja(await this.previsualizar(esIsbn ? sinGuiones : limpio.toUpperCase()));

    if (this.bandeja().some((actual) => actual.identificador === item.identificador)) {
      throw new Error(
        esIsbn
          ? `El ejemplar ${item.identificador} de «${item.titulo}» ya está en tu bandeja. Para llevar otra copia, escanea su código BTK.`
          : 'Ese ejemplar ya está en tu bandeja.',
      );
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

  /** Consulta al servidor la ficha y disponibilidad real del ejemplar (código BTK o ISBN). */
  private async previsualizar(codigo: string): Promise<PreviewEjemplarPrestamoDto> {
    try {
      return await this.api.invoke(previsualizarEjemplarPrestamo, { codigo });
    } catch (error: unknown) {
      const status = (error as { status?: number } | null)?.status;
      const porDefecto =
        status === 404
          ? 'No encontramos ningún libro con ese código o ISBN.'
          : status === 409
            ? 'Ese ejemplar no está disponible para préstamo.'
            : 'No fue posible consultar el libro. Intenta de nuevo.';
      throw new Error(mensajeDeError(error, porDefecto), { cause: error });
    }
  }
}

function aBandeja(vista: PreviewEjemplarPrestamoDto): LibroEnBandeja {
  const ubicacion = [vista.pasillo, vista.estante, vista.nivelRepisa]
    .map((parte) => parte?.trim())
    .filter((parte): parte is string => !!parte)
    .join(' · ');
  return {
    identificador: vista.codigoInventario,
    titulo: vista.titulo,
    autor: vista.autores.join(', '),
    signatura: vista.signaturaTopografica || null,
    ubicacion: ubicacion || null,
    portadaUrl: vista.portadaUrl,
    libroId: vista.libroId,
  };
}

function moneda(valor: number): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(valor);
}
