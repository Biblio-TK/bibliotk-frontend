export type TipoOperacionOffline = 'PRESTAMO' | 'DEVOLUCION';
export type EstadoTransaccionOffline = 'PENDIENTE' | 'SINCRONIZADO' | 'CONFLICTO';

export interface PrestamoOfflinePayload {
  identificadorUsuario: string;
  identificadorEjemplar: string;
  nombreLector?: string;
  matriculaLector?: string;
  tituloEjemplar?: string;
  codigoInventario?: string;
  diasPrestamo?: number;
}

/**
 * Referencia al préstamo que se devuelve; se envía una sola en `POST /sync/batch`:
 * - `prestamoId`: UUID de un préstamo que ya existía en el servidor.
 * - `prestamoIdTransaccionLocal`: préstamo capturado offline que aún no se sincroniza.
 * - `identificadorEjemplar`: código del ejemplar cuando el préstamo no pudo consultarse sin red.
 */
export interface DevolucionOfflinePayload {
  prestamoId?: string;
  prestamoIdTransaccionLocal?: string;
  identificadorEjemplar?: string;
  devueltoConDanos: boolean;
  notasDevolucion?: string;
  estadoEjemplarDestino?: 'DISPONIBLE' | 'EN_REPARACION' | 'EXTRAVIADO' | 'BAJA';
  montoMultaDano?: number;
  nombreLector?: string;
  matriculaLector?: string;
  tituloEjemplar?: string;
  codigoInventario?: string;
}

export interface TransaccionOfflineItem {
  idTransaccionLocal: string;
  tipoOperacion: TipoOperacionOffline;
  timestampEventoLocal: string;
  estado: EstadoTransaccionOffline;
  intentosSincronizacion: number;
  ultimoError?: string | null;
  prestamoPayload?: PrestamoOfflinePayload;
  devolucionPayload?: DevolucionOfflinePayload;
}

export interface ResumenColaOffline {
  total: number;
  pendientes: number;
  sincronizados: number;
  conflictos: number;
  prestamosPendientes: number;
  devolucionesPendientes: number;
}
