import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import type { CrearAlumnoAdminDto } from '../../../../core/api/models/crear-alumno-admin-dto';
import type { KpisUsuariosDto } from '../../../../core/api/models/kpis-usuarios-dto';
import type { UsuarioConCredencialDto } from '../../../../core/api/models/usuario-con-credencial-dto';
import { ConnectivityObserverService } from '../../../../core/services/connectivity-observer.service';
import { esCancelacionMfa } from '../../../../core/services/api-error.util';
import { CapturaFotoComponent } from '../../../../shared/components/captura-foto/captura-foto.component';
import { ArchivoUrlPipe } from '../../../../shared/pipes/archivo-url.pipe';
import { RequisitosContrasenaComponent } from '../../../../shared/components/requisitos-contrasena/requisitos-contrasena.component';
import {
  DIAS_PRESTAMO,
  LIMITE_LIBROS,
  PASSWORD_MAX_LENGTH,
  contrasenaRobusta,
  fechaNoPasada,
  finDelDiaLocalIso,
  hoyLocal,
} from '../../../../shared/validators/usuario.validators';
import { BloquearCierreDialogoDirective } from '../../../../shared/directives/bloquear-cierre-dialogo.directive';
import { DictamenDialogComponent } from '../../components/dictamen-dialog/dictamen-dialog.component';
import { CarnetPdfService } from '../../services/carnet-pdf.service';
import type { AccionDictamen } from '../../services/dictamen-usuarios.service';
import { type EstadoCuenta, PadronUsuariosService } from '../../services/padron-usuarios.service';

const FILTROS_ESTADO: { valor: EstadoCuenta | null; texto: string }[] = [
  { valor: null, texto: 'Todos' },
  { valor: 'PENDIENTE', texto: 'Pendientes' },
  { valor: 'ACTIVO', texto: 'Activos' },
  { valor: 'RECHAZADO', texto: 'Rechazados' },
  { valor: 'SUSPENDIDO', texto: 'Suspendidos' },
];

/** El modo offline solo encola préstamos y devoluciones; la gestión de usuarios requiere red. */
export const MENSAJE_SIN_CONEXION =
  'La gestión de usuarios requiere conexión a internet. El modo sin conexión solo aplica a préstamos y devoluciones.';

const ACCIONES_POR_ESTADO: Partial<Record<EstadoCuenta, AccionDictamen[]>> = {
  PENDIENTE: ['APROBAR', 'RECHAZAR'],
  ACTIVO: ['SUSPENDER'],
  SUSPENDIDO: ['REACTIVAR'],
  RECHAZADO: ['REACTIVAR'],
};

const ETIQUETA_ACCION: Record<AccionDictamen, string> = {
  APROBAR: 'Aprobar',
  RECHAZAR: 'Rechazar',
  SUSPENDER: 'Suspender',
  REACTIVAR: 'Reactivar',
};

type EstadoVisual = 'SOLVENTE' | 'MORA' | 'SUSPENDIDO' | 'PENDIENTE' | 'RECHAZADO' | 'INACTIVO';
type ModoFormulario = 'CREAR' | 'EDITAR';
type TipoConfirmacion = 'REGENERAR' | 'BAJA';

interface FilaPadron extends UsuarioConCredencialDto {
  nombreCompleto: string;
  iniciales: string;
  estadoVisual: EstadoVisual;
  estadoEtiqueta: string;
  notaEstado: string;
}

interface Confirmacion {
  tipo: TipoConfirmacion;
  usuario: FilaPadron;
}

const KPIS_VACIOS: KpisUsuariosDto = {
  totalUsuarios: 0,
  usuariosSolventes: 0,
  porcentajeSolvencia: 0,
  conMora: 0,
  montoMoraTotal: 0,
  credencialesEmitidas: 0,
  credencialesPendientes: 0,
};

const MESES_CORTOS = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

@Component({
  selector: 'app-padron-page',
  standalone: true,
  imports: [
    ArchivoUrlPipe,
    BloquearCierreDialogoDirective,
    CapturaFotoComponent,
    DictamenDialogComponent,
    FormsModule,
    ReactiveFormsModule,
    DialogModule,
    RequisitosContrasenaComponent,
  ],
  templateUrl: './padron-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PadronPageComponent implements OnInit {
  protected readonly padron = inject(PadronUsuariosService);
  protected readonly anioActual = new Date().getFullYear();
  private readonly carnetPdf = inject(CarnetPdfService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly conectividad = inject(ConnectivityObserverService);

  private readonly buscador = viewChild<ElementRef<HTMLInputElement>>('buscador');
  private readonly busqueda$ = new Subject<string>();
  private readonly fotosFallidas = signal<ReadonlySet<string>>(new Set());

  protected readonly sinConexion = computed<boolean>(() => !this.conectividad.isOnline());
  protected readonly mensajeSinConexion = MENSAJE_SIN_CONEXION;
  protected readonly terminoBusqueda = signal<string>('');
  protected readonly filtrosEstado = FILTROS_ESTADO;
  protected readonly enDictamen = signal<FilaPadron | null>(null);
  protected readonly accionDictamen = signal<AccionDictamen | null>(null);
  protected readonly filas = computed<FilaPadron[]>(() =>
    this.padron.usuarios().map((usuario) => this.aFila(usuario)),
  );
  protected readonly kpis = computed<KpisUsuariosDto>(() => this.padron.kpis() ?? KPIS_VACIOS);
  protected readonly porcentajeCredenciales = computed<number>(() => {
    const kpis = this.kpis();
    return kpis.totalUsuarios > 0
      ? Math.round((kpis.credencialesEmitidas / kpis.totalUsuarios) * 100)
      : 0;
  });
  protected readonly paginas = computed<number[]>(() =>
    this.calcularPaginas(this.padron.totalPaginas(), this.padron.pagina()),
  );

  protected readonly carnetAbierto = signal<boolean>(false);
  protected readonly usuarioCarnet = signal<FilaPadron | null>(null);
  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly generandoQr = signal<boolean>(false);

  protected readonly formularioAbierto = signal<boolean>(false);
  protected readonly modoFormulario = signal<ModoFormulario>('CREAR');
  protected readonly usuarioEditando = signal<FilaPadron | null>(null);
  protected readonly guardando = signal<boolean>(false);
  protected readonly showPassword = signal<boolean>(false);
  protected readonly camaraAbierta = signal<boolean>(false);
  /** Fotografía tomada con la cámara; se sube al guardar el formulario. */
  protected readonly fotoCapturada = signal<File | null>(null);
  protected readonly fotoCapturadaUrl = signal<string | null>(null);
  protected readonly fechaMinimaHoy = signal<string>(hoyLocal());
  protected readonly limiteLibros = LIMITE_LIBROS;
  protected readonly diasPrestamo = DIAS_PRESTAMO;

  protected readonly confirmacion = signal<Confirmacion | null>(null);
  protected readonly procesandoConfirmacion = signal<boolean>(false);

  protected readonly formulario = new FormGroup({
    matriculaOIdentificador: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3), Validators.maxLength(50)],
    }),
    nombre: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2), Validators.maxLength(100)],
    }),
    apellidos: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2), Validators.maxLength(100)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        contrasenaRobusta,
        Validators.maxLength(PASSWORD_MAX_LENGTH),
      ],
    }),
    telefono: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(20)],
    }),
    fotografiaUrl: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(2048)],
    }),
    carreraOArea: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(120)],
    }),
    limiteLibros: new FormControl(3, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(LIMITE_LIBROS.min),
        Validators.max(LIMITE_LIBROS.max),
      ],
    }),
    diasPrestamo: new FormControl(14, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(DIAS_PRESTAMO.min),
        Validators.max(DIAS_PRESTAMO.max),
      ],
    }),
    fechaExpiracionCredencial: new FormControl('', {
      nonNullable: true,
      validators: [fechaNoPasada],
    }),
  });

  ngOnInit(): void {
    this.busqueda$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((termino) => {
        void this.padron.buscar(termino);
      });

    void this.padron.cargarTodo();
    this.destroyRef.onDestroy(() => this.descartarFotoCapturada());
  }

  @HostListener('document:keydown', ['$event'])
  protected onAtajoTeclado(event: KeyboardEvent): void {
    if (event.key === 'F4') {
      event.preventDefault();
      if (!this.formularioAbierto() && !this.carnetAbierto() && !this.confirmacion()) {
        this.abrirNuevoAlumno();
      }
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key.toLowerCase() !== 'q') {
      return;
    }

    const objetivo = event.target as HTMLElement | null;
    const etiqueta = objetivo?.tagName;
    if (
      etiqueta === 'INPUT' ||
      etiqueta === 'TEXTAREA' ||
      etiqueta === 'SELECT' ||
      objetivo?.isContentEditable
    ) {
      return;
    }

    event.preventDefault();
    this.buscador()?.nativeElement.focus();
  }

  protected onBusquedaChange(valor: string): void {
    this.terminoBusqueda.set(valor);
    this.busqueda$.next(valor);
  }

  protected limpiarBusqueda(): void {
    this.onBusquedaChange('');
    this.buscador()?.nativeElement.focus();
  }

  protected async irAPagina(pagina: number): Promise<void> {
    await this.padron.irAPagina(pagina);
  }

  protected filtrarPorEstado(estado: EstadoCuenta | null): void {
    void this.padron.filtrarPorEstado(estado);
  }

  protected accionesDe(usuario: FilaPadron): AccionDictamen[] {
    return ACCIONES_POR_ESTADO[usuario.estado] ?? [];
  }

  protected etiquetaAccion(accion: AccionDictamen): string {
    return ETIQUETA_ACCION[accion];
  }

  protected abrirDictamen(usuario: FilaPadron, accion: AccionDictamen): void {
    if (!this.requiereConexion()) {
      return;
    }
    this.enDictamen.set(usuario);
    this.accionDictamen.set(accion);
  }

  protected cerrarDictamen(): void {
    this.enDictamen.set(null);
    this.accionDictamen.set(null);
  }

  protected async alResolverDictamen(): Promise<void> {
    this.cerrarDictamen();
    this.carnetAbierto.set(false);
    await this.recargar();
  }

  protected async recargar(): Promise<void> {
    await Promise.all([this.padron.cargarKpis(), this.padron.cargarPagina()]);
  }

  protected async exportarPadron(): Promise<void> {
    try {
      await this.padron.exportarPadron();
      this.messageService.add({
        severity: 'success',
        summary: 'Padrón exportado',
        detail: 'Se descargó el padrón de alumnos en formato CSV.',
      });
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo exportar',
        detail: this.padron.mensajeDeError(error),
      });
    }
  }

  protected abrirNuevoAlumno(): void {
    if (!this.requiereConexion()) {
      return;
    }
    this.modoFormulario.set('CREAR');
    this.usuarioEditando.set(null);
    this.showPassword.set(false);
    this.prepararFormulario('CREAR');
    this.descartarFotoCapturada();
    this.formulario.reset({
      matriculaOIdentificador: '',
      nombre: '',
      apellidos: '',
      email: '',
      password: '',
      telefono: '',
      fotografiaUrl: '',
      carreraOArea: '',
      limiteLibros: 3,
      diasPrestamo: 14,
      fechaExpiracionCredencial: '',
    });
    this.formularioAbierto.set(true);
  }

  protected abrirEdicion(usuario: FilaPadron): void {
    if (!this.requiereConexion()) {
      return;
    }
    this.modoFormulario.set('EDITAR');
    this.usuarioEditando.set(usuario);
    this.showPassword.set(false);
    this.prepararFormulario('EDITAR');
    this.descartarFotoCapturada();
    this.formulario.reset({
      matriculaOIdentificador: usuario.matriculaOIdentificador,
      nombre: usuario.nombre,
      apellidos: usuario.apellidos,
      email: usuario.email,
      password: '',
      telefono: usuario.telefono ?? '',
      fotografiaUrl: usuario.fotografiaUrl ?? '',
      carreraOArea: usuario.carreraOArea ?? '',
      limiteLibros: usuario.limiteLibros,
      diasPrestamo: usuario.diasPrestamo,
      fechaExpiracionCredencial: usuario.credencialQr?.fechaExpiracion?.slice(0, 10) ?? '',
    });
    this.carnetAbierto.set(false);
    this.formularioAbierto.set(true);
  }

  protected cerrarFormulario(): void {
    if (this.guardando()) {
      return;
    }
    this.showPassword.set(false);
    this.formularioAbierto.set(false);
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((val) => !val);
  }

  protected abrirCamara(): void {
    if (this.guardando()) {
      return;
    }
    this.camaraAbierta.set(true);
  }

  protected usarFotoCapturada(foto: File): void {
    this.camaraAbierta.set(false);
    this.descartarFotoCapturada();
    this.fotoCapturada.set(foto);
    this.fotoCapturadaUrl.set(URL.createObjectURL(foto));
  }

  protected descartarFotoCapturada(): void {
    const url = this.fotoCapturadaUrl();
    if (url) {
      URL.revokeObjectURL(url);
    }
    this.fotoCapturadaUrl.set(null);
    this.fotoCapturada.set(null);
  }

  protected async guardarAlumno(): Promise<void> {
    if (!this.requiereConexion()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const valores = this.formulario.getRawValue();
    const cuerpo: Omit<CrearAlumnoAdminDto, 'password'> & { password?: string } = {
      matriculaOIdentificador: valores.matriculaOIdentificador.trim(),
      nombre: valores.nombre.trim(),
      apellidos: valores.apellidos.trim(),
      email: valores.email.trim(),
      telefono: valores.telefono.trim() || null,
      fotografiaUrl: valores.fotografiaUrl.trim() || null,
      carreraOArea: valores.carreraOArea.trim() || null,
      limiteLibros: valores.limiteLibros,
      diasPrestamo: valores.diasPrestamo,
      fechaExpiracionCredencial: finDelDiaLocalIso(valores.fechaExpiracionCredencial),
    };

    const password = valores.password.trim();
    if (password.length > 0) {
      cuerpo.password = password;
    }

    this.guardando.set(true);
    const foto = this.fotoCapturada();

    try {
      if (this.modoFormulario() === 'CREAR') {
        if (foto) {
          cuerpo.fotografiaUrl = await this.padron.subirFotografia(foto);
        }
        // El validador garantiza la contraseña al crear.
        await this.padron.crearAlumno({ ...cuerpo, password });
        this.messageService.add({
          severity: 'success',
          summary: 'Alumno registrado',
          detail: `Se dio de alta a ${cuerpo.nombre} ${cuerpo.apellidos} y se emitió su credencial QR.`,
        });
      } else {
        const usuario = this.usuarioEditando();
        if (!usuario) {
          return;
        }
        await this.padron.actualizarAlumno(usuario.id, cuerpo);
        // Después de los datos, para que su `fotografiaUrl` no pise la fotografía nueva.
        if (foto) {
          await this.actualizarFotografia(usuario.id, foto);
        }
        this.messageService.add({
          severity: 'success',
          summary: 'Datos actualizados',
          detail: `Se actualizó el expediente de ${cuerpo.nombre} ${cuerpo.apellidos}.`,
        });
      }

      this.formularioAbierto.set(false);
      this.showPassword.set(false);
      this.formulario.reset();
      this.descartarFotoCapturada();
      await this.recargar();
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo guardar',
        detail: this.padron.mensajeDeError(error),
      });
    } finally {
      this.guardando.set(false);
    }
  }

  /** Si falla, los datos ya quedaron guardados: se avisa sin tratarlo como error del guardado. */
  private async actualizarFotografia(id: string, foto: File): Promise<void> {
    try {
      await this.padron.actualizarFotografia(id, foto);
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Fotografía no actualizada',
        detail: `Los datos se guardaron, pero la fotografía no: ${this.padron.mensajeDeError(error)}`,
      });
    }
  }

  protected async abrirCarnet(fila: FilaPadron): Promise<void> {
    this.usuarioCarnet.set(fila);
    this.qrDataUrl.set(null);
    this.carnetAbierto.set(true);

    const credencial = fila.credencialQr;
    if (!credencial?.estaActiva) {
      return;
    }

    this.generandoQr.set(true);
    try {
      const dataUrl = await this.carnetPdf.generarQrDataUrl(credencial.qrTokenHash);
      if (this.usuarioCarnet()?.id === fila.id) {
        this.qrDataUrl.set(dataUrl);
      }
    } catch {
      this.qrDataUrl.set(null);
    } finally {
      this.generandoQr.set(false);
    }
  }

  protected async imprimirPdf(): Promise<void> {
    const usuario = this.usuarioCarnet();
    const credencial = usuario?.credencialQr;
    if (!usuario || !credencial || !credencial.estaActiva) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Credencial no disponible',
        detail: 'Este alumno aún no cuenta con una credencial QR activa.',
      });
      return;
    }

    try {
      await this.carnetPdf.generarCarnet(usuario, credencial);
      this.messageService.add({
        severity: 'success',
        summary: 'PDF generado',
        detail: 'El carnet digital se descargó listo para impresión.',
      });
    } catch (error: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo generar el PDF',
        detail: this.padron.mensajeDeError(error),
      });
    }
  }

  protected solicitarRegeneracion(): void {
    if (!this.requiereConexion()) {
      return;
    }
    const usuario = this.usuarioCarnet();
    if (!usuario) {
      return;
    }
    this.confirmacion.set({ tipo: 'REGENERAR', usuario });
  }

  protected solicitarBaja(): void {
    if (!this.requiereConexion()) {
      return;
    }
    const usuario = this.usuarioCarnet();
    if (!usuario) {
      return;
    }
    this.confirmacion.set({ tipo: 'BAJA', usuario });
  }

  protected cerrarConfirmacion(): void {
    if (this.procesandoConfirmacion()) {
      return;
    }
    this.confirmacion.set(null);
  }

  protected async confirmarAccion(): Promise<void> {
    if (!this.requiereConexion()) {
      return;
    }
    const pendiente = this.confirmacion();
    if (!pendiente) {
      return;
    }

    this.procesandoConfirmacion.set(true);

    try {
      if (pendiente.tipo === 'REGENERAR') {
        const resultado = await this.padron.regenerarCredencial(pendiente.usuario.id);

        const actualizado: UsuarioConCredencialDto = {
          ...pendiente.usuario,
          ...resultado.usuario,
          credencialQr: resultado.credencialQr,
        };
        this.usuarioCarnet.set(this.aFila(actualizado));

        const nuevoQr = await this.carnetPdf.generarQrDataUrl(resultado.credencialQr.qrTokenHash);
        this.qrDataUrl.set(nuevoQr);

        this.messageService.add({
          severity: 'success',
          summary: 'Código QR regenerado',
          detail: 'La credencial anterior quedó revocada y se emitió una nueva.',
        });
      } else {
        await this.padron.darDeBaja(pendiente.usuario.id);
        this.carnetAbierto.set(false);
        this.usuarioCarnet.set(null);
        this.qrDataUrl.set(null);

        this.messageService.add({
          severity: 'success',
          summary: 'Alumno dado de baja',
          detail: 'La cuenta quedó inactiva y su credencial QR fue deshabilitada.',
        });
      }

      this.confirmacion.set(null);
      await this.recargar();
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo completar la acción',
        detail: this.padron.mensajeDeError(error),
      });
    } finally {
      this.procesandoConfirmacion.set(false);
    }
  }

  protected fotoVisible(fila: FilaPadron): boolean {
    return !!fila.fotografiaUrl && !this.fotosFallidas().has(fila.id);
  }

  protected onFotoError(id: string): void {
    this.fotosFallidas.update((actuales) => {
      const siguiente = new Set(actuales);
      siguiente.add(id);
      return siguiente;
    });
  }

  protected claseEstado(estado: EstadoVisual): string {
    switch (estado) {
      case 'SOLVENTE':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70';
      case 'MORA':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70';
      case 'SUSPENDIDO':
        return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/70';
      case 'PENDIENTE':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';
      case 'RECHAZADO':
        return 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
      case 'INACTIVO':
        return 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700';
    }
  }

  protected clasePunto(estado: EstadoVisual): string {
    switch (estado) {
      case 'SOLVENTE':
        return 'bg-emerald-500';
      case 'MORA':
        return 'bg-rose-500';
      case 'SUSPENDIDO':
        return 'bg-violet-500';
      case 'PENDIENTE':
        return 'bg-amber-500';
      case 'RECHAZADO':
        return 'bg-slate-500';
      case 'INACTIVO':
        return 'bg-slate-300';
    }
  }

  protected claseBarraAcento(estado: EstadoVisual): string {
    return estado === 'SOLVENTE'
      ? 'bg-indigo-500'
      : estado === 'PENDIENTE'
        ? 'bg-amber-500'
        : 'bg-rose-500';
  }

  protected formatearNumero(valor: number): string {
    return new Intl.NumberFormat('es-MX').format(valor);
  }

  protected formatearMoneda(valor: number): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      minimumFractionDigits: 2,
    }).format(valor);
  }

  protected formatearVigencia(fecha: string | null | undefined): string {
    if (!fecha) {
      return 'SIN VENCIMIENTO';
    }

    const valor = new Date(fecha);
    if (Number.isNaN(valor.getTime())) {
      return 'SIN VENCIMIENTO';
    }

    const dia = String(valor.getDate()).padStart(2, '0');
    return `${dia} / ${MESES_CORTOS[valor.getMonth()]} / ${valor.getFullYear()}`;
  }

  /**
   * Al crear, la contraseña es obligatoria; al editar puede quedar vacía (no se cambia),
   * pero si se escribe debe cumplir la misma política robusta.
   */
  private prepararFormulario(modo: ModoFormulario): void {
    const password = this.formulario.controls.password;
    password.setValidators(
      modo === 'CREAR'
        ? [Validators.required, contrasenaRobusta, Validators.maxLength(PASSWORD_MAX_LENGTH)]
        : [contrasenaRobusta, Validators.maxLength(PASSWORD_MAX_LENGTH)],
    );
    password.updateValueAndValidity();
    this.fechaMinimaHoy.set(hoyLocal());
  }

  /** Avisa y devuelve `false` si no hay conexión para una operación de escritura. */
  private requiereConexion(): boolean {
    if (!this.sinConexion()) {
      return true;
    }
    this.messageService.add({
      severity: 'warn',
      summary: 'Se requiere conexión',
      detail: MENSAJE_SIN_CONEXION,
    });
    return false;
  }

  private aFila(usuario: UsuarioConCredencialDto): FilaPadron {
    const estadoVisual = this.estadoDe(usuario);
    return {
      ...usuario,
      nombreCompleto: `${usuario.nombre} ${usuario.apellidos}`.trim(),
      iniciales: this.iniciales(usuario),
      estadoVisual,
      estadoEtiqueta: this.etiquetaDe(estadoVisual),
      notaEstado:
        estadoVisual === 'MORA'
          ? `${this.formatearMoneda(usuario.montoMora)} pendiente`
          : estadoVisual === 'SUSPENDIDO' || estadoVisual === 'RECHAZADO'
            ? (usuario.motivoRechazoOSuspension ??
              (estadoVisual === 'SUSPENDIDO' ? 'Cuenta suspendida' : 'Solicitud rechazada'))
            : estadoVisual === 'PENDIENTE'
              ? 'Dictamen pendiente'
              : 'Sin sanciones',
    };
  }

  private estadoDe(usuario: UsuarioConCredencialDto): EstadoVisual {
    if (usuario.estado === 'SUSPENDIDO') {
      return 'SUSPENDIDO';
    }
    if (usuario.estado === 'PENDIENTE') {
      return 'PENDIENTE';
    }
    if (usuario.estado === 'RECHAZADO') {
      return 'RECHAZADO';
    }
    if (usuario.estado === 'INACTIVO') {
      return 'INACTIVO';
    }
    if (usuario.conMora) {
      return 'MORA';
    }
    return 'SOLVENTE';
  }

  private etiquetaDe(estado: EstadoVisual): string {
    switch (estado) {
      case 'SOLVENTE':
        return 'Activo / Solvente';
      case 'MORA':
        return 'Con Mora Activa';
      case 'SUSPENDIDO':
        return 'Suspendido';
      case 'PENDIENTE':
        return 'Pendiente';
      case 'RECHAZADO':
        return 'Rechazado';
      case 'INACTIVO':
        return 'Dado de baja';
    }
  }

  private iniciales(usuario: UsuarioConCredencialDto): string {
    const nombre = usuario.nombre.trim().charAt(0);
    const apellido = usuario.apellidos.trim().charAt(0);
    return `${nombre}${apellido}`.toUpperCase() || 'AL';
  }

  private calcularPaginas(total: number, actual: number): number[] {
    const totalPaginas = Math.max(1, total);

    if (totalPaginas <= 7) {
      return Array.from({ length: totalPaginas }, (_, indice) => indice + 1);
    }

    const candidatas = new Set<number>([1, totalPaginas, actual - 1, actual, actual + 1]);
    const ordenadas = [...candidatas]
      .filter((pagina) => pagina >= 1 && pagina <= totalPaginas)
      .sort((a, b) => a - b);

    const resultado: number[] = [];
    let anterior = 0;

    for (const pagina of ordenadas) {
      if (anterior > 0 && pagina - anterior > 1) {
        resultado.push(0);
      }
      resultado.push(pagina);
      anterior = pagina;
    }

    return resultado;
  }
}
