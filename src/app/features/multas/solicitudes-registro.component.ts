import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import type { MetadatosPaginacionUsuariosDto } from '../../core/api/models/metadatos-paginacion-usuarios-dto';
import type { UsuarioConCredencialDto } from '../../core/api/models/usuario-con-credencial-dto';
import { mensajeDeError } from '../../core/services/api-error.util';
import { DictamenDialogComponent } from '../usuarios/components/dictamen-dialog/dictamen-dialog.component';
import {
  type AccionDictamen,
  DictamenUsuariosService,
  SOLICITUDES_POR_PAGINA,
} from '../usuarios/services/dictamen-usuarios.service';
import { resolverUrlArchivo } from '../../shared/utils/archivo-url';

/** Solicitudes de registro pendientes de dictamen (RF-02, Wireframe 15.B.4). */
@Component({
  selector: 'app-solicitudes-registro',
  standalone: true,
  imports: [DialogModule, DictamenDialogComponent],
  templateUrl: './solicitudes-registro.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SolicitudesRegistroComponent implements OnInit {
  /** Se emite tras cada dictamen para que el contenedor actualice sus cifras. */
  readonly cambio = output<void>();

  private readonly dictamen = inject(DictamenUsuariosService);

  protected readonly solicitudes = signal<UsuarioConCredencialDto[]>([]);
  protected readonly meta = signal<MetadatosPaginacionUsuariosDto | null>(null);
  protected readonly pagina = signal<number>(1);
  protected readonly busqueda = signal<string>('');
  protected readonly cargando = signal<boolean>(false);
  protected readonly error = signal<string | null>(null);
  protected readonly procesandoId = this.dictamen.procesandoId;

  protected readonly detalle = signal<UsuarioConCredencialDto | null>(null);
  protected readonly fotosFallidas = signal<ReadonlySet<string>>(new Set());
  protected readonly enDictamen = signal<UsuarioConCredencialDto | null>(null);
  protected readonly accion = signal<AccionDictamen | null>(null);

  protected readonly desde = computed(() => {
    const meta = this.meta();
    return meta && meta.totalItems > 0 ? (meta.page - 1) * SOLICITUDES_POR_PAGINA + 1 : 0;
  });
  protected readonly hasta = computed(() => {
    const meta = this.meta();
    return meta ? Math.min(meta.page * SOLICITUDES_POR_PAGINA, meta.totalItems) : 0;
  });

  private solicitud = 0;

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const respuesta = await this.dictamen.listarSolicitudes(this.pagina(), this.busqueda());
      if (solicitud !== this.solicitud) {
        return;
      }
      const ultima = Math.max(1, respuesta.meta.totalPages);
      if (respuesta.data.length === 0 && this.pagina() > ultima) {
        this.pagina.set(ultima);
        await this.cargar();
        return;
      }
      this.solicitudes.set(respuesta.data);
      this.meta.set(respuesta.meta);
    } catch (error: unknown) {
      if (solicitud === this.solicitud) {
        this.error.set(mensajeDeError(error, 'No fue posible cargar las solicitudes.'));
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  protected buscar(termino: string): void {
    this.busqueda.set(termino);
    this.pagina.set(1);
    void this.cargar();
  }

  protected irAPagina(pagina: number): void {
    this.pagina.set(pagina);
    void this.cargar();
  }

  protected dictaminar(usuario: UsuarioConCredencialDto, accion: AccionDictamen): void {
    this.detalle.set(null);
    this.enDictamen.set(usuario);
    this.accion.set(accion);
  }

  protected cerrarDictamen(): void {
    this.enDictamen.set(null);
    this.accion.set(null);
  }

  protected async alResolver(): Promise<void> {
    this.cerrarDictamen();
    await this.cargar();
    this.cambio.emit();
  }

  protected fotoDe(usuario: UsuarioConCredencialDto): string | null {
    return usuario.fotografiaUrl && !this.fotosFallidas().has(usuario.id)
      ? resolverUrlArchivo(usuario.fotografiaUrl)
      : null;
  }

  protected marcarFotoFallida(usuario: UsuarioConCredencialDto): void {
    this.fotosFallidas.update((fallidas) => new Set([...fallidas, usuario.id]));
  }

  protected iniciales(usuario: UsuarioConCredencialDto): string {
    return `${usuario.nombre.charAt(0)}${usuario.apellidos.charAt(0)}`.toUpperCase();
  }

  protected fecha(fechaIso: string): string {
    const fecha = new Date(fechaIso);
    return Number.isNaN(fecha.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(fecha);
  }
}
