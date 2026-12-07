export type FormatoMaterial = 'FISICO' | 'DIGITAL';
export type TipoAdquisicion = 'COMPRA' | 'DONACION' | 'OTRO';
export type EstadoEjemplar =
  'DISPONIBLE' | 'PRESTADO' | 'SOLO_SALA' | 'EN_REPARACION' | 'EXTRAVIADO' | 'BAJA';

export interface AutorDTO {
  id?: number;
  nombreCompleto: string;
  esPrincipal: boolean;
  rol?: string; // ej. 'Autor', 'Editor', 'Ilustrador', 'Traductor'
}

export interface CategoriaDTO {
  id: number;
  nombre: string;
  codigoDewey: string;
  descripcion?: string;
}

export interface LibroMetadatosDTO {
  id?: string;
  isbn?: string;
  isbn10?: string;
  titulo: string;
  subtitulo?: string;
  autores: AutorDTO[];
  editorial?: string;
  anioPublicacion?: number;
  edicion?: string;
  idioma?: string;
  numeroPaginas?: number;
  descripcion?: string;
  portadaUrl?: string;
  categoriaId?: number;
  formato: FormatoMaterial;
  urlRecursoDigital?: string;
  extraidoDeApi: boolean;
  registradoPorId?: string;
  /** Costo de reposición por libro (`libros.costo_estimado`), entre $0 y $50,000 MXN. */
  costoEstimado?: number | null;
}

/** Ubicación física individual capturada para un ejemplar del lote. */
export interface UbicacionEjemplarDTO {
  pasillo: string;
  estante: string;
  nivelRepisa?: string | null;
}

export type ModoUbicacionLote = 'MISMA' | 'INDIVIDUAL';

export interface EjemplarInduccionDTO {
  id?: string;
  libroId?: string;
  codigoInventario?: string;
  signaturaTopografica: string;
  pasillo: string;
  estante: string;
  nivelRepisa?: string | null;
  adquisicion: TipoAdquisicion;
  fechaAdquisicion?: string;
  donadorOProveedor?: string;
  observacionesCondicion?: string;
  estado: EstadoEjemplar;
}

export interface RegistroMaterialCompletoPayload {
  libro: LibroMetadatosDTO;
  ejemplar: EjemplarInduccionDTO;
  guardadoEnServidor?: boolean;
  fechaRegistro?: string;
}
