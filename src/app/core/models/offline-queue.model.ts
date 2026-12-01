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

export interface DevolucionOfflinePayload {
  prestamoId: string;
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
