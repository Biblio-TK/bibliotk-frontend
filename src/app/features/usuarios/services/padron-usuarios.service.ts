import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../../core/api/api';
import { subirArchivoStorage } from '../../../core/api/fn/almacenamiento/subir-archivo-storage';
import { actualizarAlumno } from '../../../core/api/fn/usuarios/actualizar-alumno';
import { actualizarFotografiaUsuario } from '../../../core/api/fn/usuarios/actualizar-fotografia-usuario';
import { crearAlumno } from '../../../core/api/fn/usuarios/crear-alumno';
import { darDeBajaAlumno } from '../../../core/api/fn/usuarios/dar-de-baja-alumno';
import { listarUsuarios } from '../../../core/api/fn/usuarios/listar-usuarios';
import { obtenerKpisUsuarios } from '../../../core/api/fn/usuarios/obtener-kpis-usuarios';
import { regenerarCredencialQr } from '../../../core/api/fn/usuarios/regenerar-credencial-qr';
import type { ActualizarAlumnoDto } from '../../../core/api/models/actualizar-alumno-dto';
import type { CrearAlumnoAdminDto } from '../../../core/api/models/crear-alumno-admin-dto';
import type { ExpedienteCredencialQrDto } from '../../../core/api/models/expediente-credencial-qr-dto';
import type { KpisUsuariosDto } from '../../../core/api/models/kpis-usuarios-dto';
import type { UsuarioConCredencialDto } from '../../../core/api/models/usuario-con-credencial-dto';
import type { UsuarioPublicoDto } from '../../../core/api/models/usuario-publico-dto';

export type EstadoCuenta = UsuarioPublicoDto['estado'];

const PAGINA_INICIAL = 1;
const REGISTROS_POR_PAGINA = 10;
const LIMITE_EXPORTACION = 100;

@Injectable({ providedIn: 'root' })
export class PadronUsuariosService {
  private readonly api = inject(Api);

  readonly kpis = signal<KpisUsuariosDto | null>(null);
  readonly usuarios = signal<UsuarioConCredencialDto[]>([]);
  readonly cargando = signal<boolean>(false);
  readonly cargandoKpis = signal<boolean>(false);
  readonly exportando = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  readonly pagina = signal<number>(PAGINA_INICIAL);
  readonly limite = signal<number>(REGISTROS_POR_PAGINA);
  readonly totalItems = signal<number>(0);
  readonly terminoBusqueda = signal<string>('');
  readonly estado = signal<EstadoCuenta | null>(null);

  private solicitud = 0;

  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.totalItems() / this.limite())));

  readonly desde = computed(() =>
    this.totalItems() === 0 ? 0 : (this.pagina() - 1) * this.limite() + 1,
  );

  readonly hasta = computed(() => Math.min(this.pagina() * this.limite(), this.totalItems()));

  async cargarTodo(): Promise<void> {
    await Promise.all([this.cargarKpis(), this.cargarPagina()]);
  }

  async cargarKpis(): Promise<void> {
    this.cargandoKpis.set(true);
    try {
      const kpis = await this.api.invoke(obtenerKpisUsuarios, {});
      this.kpis.set(kpis);
    } catch (error: unknown) {
      this.error.set(this.mensajeDeError(error));
    } finally {
      this.cargandoKpis.set(false);
    }
  }

  async cargarPagina(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);

    try {
      const respuesta = await this.api.invoke(listarUsuarios, {
        page: this.pagina(),
        limit: this.limite(),
        rol: 'LECTOR',
        estado: this.estado() ?? undefined,
        search: this.terminoBusqueda().trim() || undefined,
      });
      if (solicitud !== this.solicitud) {
        return;
      }

      this.usuarios.set(respuesta.data);
      this.totalItems.set(respuesta.meta.totalItems);

      if (respuesta.meta.page !== this.pagina()) {
        this.pagina.set(respuesta.meta.page);
      }
    } catch (error: unknown) {
      if (solicitud !== this.solicitud) {
        return;
      }
      this.error.set(this.mensajeDeError(error));
      this.usuarios.set([]);
      this.totalItems.set(0);
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  async buscar(termino: string): Promise<void> {
    this.terminoBusqueda.set(termino);
    this.pagina.set(PAGINA_INICIAL);
    await this.cargarPagina();
  }

  async filtrarPorEstado(estado: EstadoCuenta | null): Promise<void> {
    this.estado.set(estado);
    this.pagina.set(PAGINA_INICIAL);
    await this.cargarPagina();
  }

  async irAPagina(pagina: number): Promise<void> {
    const destino = Math.min(Math.max(pagina, 1), this.totalPaginas());
    if (destino === this.pagina()) {
      return;
    }

    this.pagina.set(destino);
    await this.cargarPagina();
  }

  async crearAlumno(dto: CrearAlumnoAdminDto): Promise<ExpedienteCredencialQrDto> {
    return this.api.invoke(crearAlumno, { body: dto });
  }

  async actualizarAlumno(id: string, dto: ActualizarAlumnoDto): Promise<UsuarioPublicoDto> {
    return this.api.invoke(actualizarAlumno, { id, body: dto });
  }

  /** Sube una fotografía a `POST /storage/upload` (carpeta `usuarios`) y devuelve su URL. */
  async subirFotografia(foto: Blob): Promise<string> {
    const { url } = await this.api.invoke(subirArchivoStorage, {
      carpeta: 'usuarios',
      body: { file: foto },
    });
    return url;
  }

  /** Reemplaza la fotografía de un usuario existente (`PATCH /usuarios/:id/foto`). */
  async actualizarFotografia(id: string, foto: Blob): Promise<UsuarioPublicoDto> {
    return this.api.invoke(actualizarFotografiaUsuario, { id, body: { foto } });
  }

  async regenerarCredencial(id: string): Promise<ExpedienteCredencialQrDto> {
    return this.api.invoke(regenerarCredencialQr, { id });
  }

  async darDeBaja(id: string): Promise<UsuarioPublicoDto> {
    return this.api.invoke(darDeBajaAlumno, { id });
  }

  async exportarPadron(): Promise<void> {
    this.exportando.set(true);

    try {
      const filas: UsuarioConCredencialDto[] = [];
      let pagina = 1;
      let totalPaginas = 1;

      do {
        const respuesta = await this.api.invoke(listarUsuarios, {
          page: pagina,
          limit: LIMITE_EXPORTACION,
          rol: 'LECTOR',
          estado: this.estado() ?? undefined,
          search: this.terminoBusqueda().trim() || undefined,
        });

        filas.push(...respuesta.data);
        totalPaginas = Math.max(1, respuesta.meta.totalPages);
        pagina += 1;
      } while (pagina <= totalPaginas);

      this.descargarCsv(filas);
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
        return 'No fue posible conectar con el servidor de Biblio-TK.';
      }
      return error.message;
    }

    if (error instanceof Error) {
      return error.message;
    }

    return 'Ocurrió un error inesperado.';
  }

  private descargarCsv(filas: UsuarioConCredencialDto[]): void {
    const encabezado = [
      'Matrícula',
      'Nombre',
      'Apellidos',
      'Correo',
      'Carrera o área',
      'Estado',
      'Con mora',
      'Monto pendiente (MXN)',
      'Credencial activa',
      'Vigencia credencial',
    ];

    const lineas = filas.map((fila) =>
      [
        fila.matriculaOIdentificador,
        fila.nombre,
        fila.apellidos,
        fila.email,
        fila.carreraOArea ?? '',
        fila.estado,
        fila.conMora ? 'SÍ' : 'NO',
        fila.montoMora.toFixed(2),
        fila.credencialQr?.estaActiva ? 'SÍ' : 'NO',
        fila.credencialQr?.fechaExpiracion ?? 'SIN VENCIMIENTO',
      ]
        .map((valor) => `"${neutralizarFormula(String(valor)).replace(/"/g, '""')}"`)
        .join(','),
    );

    const contenido = '\uFEFF' + [encabezado.join(','), ...lineas].join('\n');
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8;' }));
    enlace.download = `padron-alumnos-bibliotk-${this.fechaParaArchivo()}.csv`;
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    URL.revokeObjectURL(enlace.href);
  }

  private fechaParaArchivo(): string {
    const hoy = new Date();
    const dia = String(hoy.getDate()).padStart(2, '0');
    const mes = String(hoy.getMonth() + 1).padStart(2, '0');
    return `${hoy.getFullYear()}-${mes}-${dia}`;
  }
}

/** Evita que una hoja de cálculo interprete como fórmula un dato escrito por un solicitante. */
function neutralizarFormula(valor: string): string {
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
}
