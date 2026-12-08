import { ChangeDetectionStrategy, Component, OnInit, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { Api } from '../../../../core/api/api';
import { mfaResetUsuario } from '../../../../core/api/fn/auth-mfa/mfa-reset-usuario';
import { actualizarPersonal } from '../../../../core/api/fn/usuarios/actualizar-personal';
import { crearPersonal } from '../../../../core/api/fn/usuarios/crear-personal';
import { darDeBajaPersonal } from '../../../../core/api/fn/usuarios/dar-de-baja-personal';
import { listarPersonal } from '../../../../core/api/fn/usuarios/listar-personal';
import type { ActualizarPersonalDto } from '../../../../core/api/models/actualizar-personal-dto';
import type { CrearPersonalDto } from '../../../../core/api/models/crear-personal-dto';
import type { EstadoMfaPersonalDto } from '../../../../core/api/models/estado-mfa-personal-dto';
import type { PersonalConMfaDto } from '../../../../core/api/models/personal-con-mfa-dto';
import type { UsuarioPublicoDto } from '../../../../core/api/models/usuario-publico-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import {
  esCancelacionMfa,
  estadoHttpDeError,
  mensajeDeError,
} from '../../../../core/services/api-error.util';
import { RequisitosContrasenaComponent } from '../../../../shared/components/requisitos-contrasena/requisitos-contrasena.component';
import { BloquearCierreDialogoDirective } from '../../../../shared/directives/bloquear-cierre-dialogo.directive';
import {
  PASSWORD_MAX_LENGTH,
  contrasenaRobusta,
} from '../../../../shared/validators/usuario.validators';

const LIMITE_PERSONAL = 20;

export const INSTRUCCIONES_POST_RESET_MFA =
  'Inicia sesión de nuevo y configura MFA desde Configuración → Seguridad';

export type EstadoVisualMfa = 'BLOQUEADO' | 'ACTIVO' | 'SIN_MFA';
export type ModoFormularioPersonal = 'CREAR' | 'EDITAR';
export type RolPersonal = CrearPersonalDto['rol'];
export type EstadoPersonal = NonNullable<ActualizarPersonalDto['estado']>;
export type CampoPersonal =
  | 'matriculaOIdentificador'
  | 'nombre'
  | 'apellidos'
  | 'email'
  | 'password'
  | 'rol'
  | 'estado'
  | 'telefono'
  | 'carreraOArea'
  | 'motivoRechazoOSuspension';

/**
 * Sección de administración de personal (`ADMIN` / `BIBLIOTECARIO`) dentro del panel
 * administrativo: listado, búsqueda, alta, edición, baja lógica y reinicio MFA.
 */
@Component({
  selector: 'app-personal-admin',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    DialogModule,
    BloquearCierreDialogoDirective,
    RequisitosContrasenaComponent,
  ],
  templateUrl: './personal-admin.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalAdminComponent implements OnInit {
  private readonly api = inject(Api);
  private readonly authService = inject(AuthService);
  private readonly mensajes = inject(MessageService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Notifica al contenedor tras alta, edición o baja para actualizar indicadores globales. */
  readonly cambioPersonal = output<void>();

  protected readonly user = this.authService.currentUser;
  protected readonly personal = signal<PersonalConMfaDto[]>([]);
  protected readonly cargando = signal<boolean>(false);
  protected readonly errorCarga = signal<boolean>(false);
  protected readonly busqueda = signal<string>('');

  protected readonly dialogoFormularioAbierto = signal<boolean>(false);
  protected readonly modoFormulario = signal<ModoFormularioPersonal>('CREAR');
  protected readonly miembroEnEdicion = signal<PersonalConMfaDto | null>(null);
  protected readonly guardando = signal<boolean>(false);
  protected readonly mostrarPassword = signal<boolean>(false);
  protected readonly intentoEnvio = signal<boolean>(false);
  protected readonly erroresCampo = signal<Partial<Record<CampoPersonal, string>>>({});
  protected readonly errorFormularioGeneral = signal<string | null>(null);

  protected readonly personalParaBaja = signal<PersonalConMfaDto | null>(null);
  protected readonly dandoDeBaja = signal<boolean>(false);

  protected readonly personalParaReset = signal<PersonalConMfaDto | null>(null);
  protected readonly reiniciandoMfa = signal<boolean>(false);
  protected readonly resetCompletado = signal<boolean>(false);
  protected readonly instruccionesCopiadas = signal<boolean>(false);
  protected readonly instruccionesPostReset = INSTRUCCIONES_POST_RESET_MFA;

  protected readonly passwordMaxLength = PASSWORD_MAX_LENGTH;

  protected readonly formulario = this.fb.group({
    matriculaOIdentificador: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(50)],
    ],
    nombre: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    apellidos: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    password: [
      '',
      [Validators.required, contrasenaRobusta, Validators.maxLength(PASSWORD_MAX_LENGTH)],
    ],
    rol: ['BIBLIOTECARIO' as RolPersonal, [Validators.required]],
    estado: ['ACTIVO' as EstadoPersonal, [Validators.required]],
    telefono: ['', [Validators.maxLength(20)]],
    carreraOArea: ['', [Validators.maxLength(120)]],
    motivoRechazoOSuspension: ['', [Validators.maxLength(500)]],
  });

  protected readonly passwordValor = toSignal(this.formulario.controls.password.valueChanges, {
    initialValue: '',
  });

  protected readonly estadoValor = toSignal(this.formulario.controls.estado.valueChanges, {
    initialValue: 'ACTIVO' as EstadoPersonal,
  });

  ngOnInit(): void {
    void this.cargarPersonal();
  }

  protected async cargarPersonal(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(false);
    try {
      const search = this.busqueda().trim();
      const respuesta = await this.api.invoke(listarPersonal, {
        page: 1,
        limit: LIMITE_PERSONAL,
        ...(search ? { search } : {}),
      });
      this.personal.set(Array.isArray(respuesta?.data) ? respuesta.data : []);
    } catch {
      this.personal.set([]);
      this.errorCarga.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  protected onBusqueda(event: Event): void {
    this.busqueda.set((event.target as HTMLInputElement).value);
  }

  protected async buscarPersonal(): Promise<void> {
    await this.cargarPersonal();
  }

  protected esCuentaPropia(miembro: Pick<PersonalConMfaDto, 'id'>): boolean {
    return miembro.id === this.user()?.id;
  }

  protected estaBloqueadoMfa(miembro: PersonalConMfaDto): boolean {
    const hasta = miembro.mfa?.bloqueadoHasta;
    if (!hasta) {
      return false;
    }
    const ms = new Date(hasta).getTime();
    return !Number.isNaN(ms) && ms > Date.now();
  }

  protected estadoMfa(miembro: PersonalConMfaDto): EstadoVisualMfa {
    if (this.estaBloqueadoMfa(miembro)) {
      return 'BLOQUEADO';
    }
    if (miembro.mfa?.habilitado) {
      return 'ACTIVO';
    }
    return 'SIN_MFA';
  }

  protected puedeReiniciarMfa(miembro: PersonalConMfaDto): boolean {
    return (
      !this.esCuentaPropia(miembro) &&
      (Boolean(miembro.mfa?.habilitado) || this.estaBloqueadoMfa(miembro))
    );
  }

  protected horaBloqueoMfa(fechaIso: string | null | undefined): string {
    if (!fechaIso) {
      return '—';
    }
    const fecha = new Date(fechaIso);
    return Number.isNaN(fecha.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(fecha);
  }

  protected fechaActivacionMfa(fechaIso: string | null | undefined): string | null {
    if (!fechaIso) {
      return null;
    }
    const fecha = new Date(fechaIso);
    return Number.isNaN(fecha.getTime())
      ? null
      : new Intl.DateTimeFormat('es-MX', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }).format(fecha);
  }

  protected abrirNuevoPersonal(): void {
    this.modoFormulario.set('CREAR');
    this.miembroEnEdicion.set(null);
    this.mostrarPassword.set(false);
    this.intentoEnvio.set(false);
    this.erroresCampo.set({});
    this.errorFormularioGeneral.set(null);

    this.formulario.controls.password.setValidators([
      Validators.required,
      contrasenaRobusta,
      Validators.maxLength(PASSWORD_MAX_LENGTH),
    ]);
    this.formulario.reset({
      matriculaOIdentificador: '',
      nombre: '',
      apellidos: '',
      email: '',
      password: '',
      rol: 'BIBLIOTECARIO',
      estado: 'ACTIVO',
      telefono: '',
      carreraOArea: '',
      motivoRechazoOSuspension: '',
    });
    this.formulario.controls.password.updateValueAndValidity();
    this.dialogoFormularioAbierto.set(true);
  }

  protected abrirEditarPersonal(miembro: PersonalConMfaDto): void {
    if (this.esCuentaPropia(miembro)) {
      return;
    }

    this.modoFormulario.set('EDITAR');
    this.miembroEnEdicion.set(miembro);
    this.mostrarPassword.set(false);
    this.intentoEnvio.set(false);
    this.erroresCampo.set({});
    this.errorFormularioGeneral.set(null);

    this.formulario.controls.password.setValidators([
      contrasenaRobusta,
      Validators.maxLength(PASSWORD_MAX_LENGTH),
    ]);

    const rol: RolPersonal = miembro.rol === 'ADMIN' ? 'ADMIN' : 'BIBLIOTECARIO';
    const estado: EstadoPersonal =
      miembro.estado === 'SUSPENDIDO' || miembro.estado === 'INACTIVO' ? miembro.estado : 'ACTIVO';

    this.formulario.reset({
      matriculaOIdentificador: miembro.matriculaOIdentificador,
      nombre: miembro.nombre,
      apellidos: miembro.apellidos,
      email: miembro.email,
      password: '',
      rol,
      estado,
      telefono: miembro.telefono ?? '',
      carreraOArea: miembro.carreraOArea ?? '',
      motivoRechazoOSuspension: miembro.motivoRechazoOSuspension ?? '',
    });
    this.formulario.controls.password.updateValueAndValidity();
    this.dialogoFormularioAbierto.set(true);
  }

  protected cerrarFormulario(): void {
    if (this.guardando()) {
      return;
    }
    this.dialogoFormularioAbierto.set(false);
    this.mostrarPassword.set(false);
    this.intentoEnvio.set(false);
    this.miembroEnEdicion.set(null);
    this.erroresCampo.set({});
    this.errorFormularioGeneral.set(null);
  }

  protected toggleMostrarPassword(): void {
    this.mostrarPassword.update((visible) => !visible);
  }

  protected limpiarErrorCampo(campo: CampoPersonal): void {
    if (this.erroresCampo()[campo]) {
      this.erroresCampo.update((actual) => {
        const copia = { ...actual };
        delete copia[campo];
        return copia;
      });
    }
    if (this.errorFormularioGeneral()) {
      this.errorFormularioGeneral.set(null);
    }
  }

  protected errorVisible(campo: CampoPersonal): string | null {
    const errorServidor = this.erroresCampo()[campo];
    if (errorServidor) {
      return errorServidor;
    }

    const control = this.formulario.controls[campo];
    if ((!this.intentoEnvio() && !control.touched && !control.dirty) || !control.errors) {
      return null;
    }

    if (control.errors['required']) {
      return 'Este campo es obligatorio.';
    }
    if (control.errors['email']) {
      return 'Ingresa un correo electrónico válido.';
    }
    if (control.errors['contrasenaDebil']) {
      return 'La contraseña no cumple con todos los requisitos de seguridad.';
    }
    if (control.errors['minlength']) {
      return 'Ingresa al menos 2 caracteres.';
    }
    if (control.errors['maxlength']) {
      return 'Supera la longitud máxima permitida.';
    }
    return null;
  }

  protected async guardarPersonal(): Promise<void> {
    this.intentoEnvio.set(true);
    this.erroresCampo.set({});
    this.errorFormularioGeneral.set(null);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    if (this.guardando()) {
      return;
    }

    const raw = this.formulario.getRawValue();
    const modo = this.modoFormulario();
    const miembro = this.miembroEnEdicion();

    if (modo === 'EDITAR' && (!miembro || this.esCuentaPropia(miembro))) {
      return;
    }

    this.guardando.set(true);
    try {
      if (modo === 'CREAR') {
        const telefono = raw.telefono.trim();
        const carreraOArea = raw.carreraOArea.trim();
        const body: CrearPersonalDto = {
          matriculaOIdentificador: raw.matriculaOIdentificador.trim(),
          nombre: raw.nombre.trim(),
          apellidos: raw.apellidos.trim(),
          email: raw.email.trim(),
          password: raw.password,
          rol: raw.rol,
          ...(telefono ? { telefono } : {}),
          ...(carreraOArea ? { carreraOArea } : {}),
        };

        await this.api.invoke(crearPersonal, { body });
        this.mensajes.add({
          severity: 'success',
          summary: 'Personal registrado',
          detail: `Se dio de alta a ${body.nombre} ${body.apellidos} (${this.etiquetaRol(body.rol)}).`,
        });
      } else if (miembro) {
        const telefono = raw.telefono.trim();
        const carreraOArea = raw.carreraOArea.trim();
        const motivo = raw.motivoRechazoOSuspension.trim();
        const body: ActualizarPersonalDto = {
          matriculaOIdentificador: raw.matriculaOIdentificador.trim(),
          nombre: raw.nombre.trim(),
          apellidos: raw.apellidos.trim(),
          email: raw.email.trim(),
          rol: raw.rol,
          estado: raw.estado,
          telefono: telefono || null,
          carreraOArea: carreraOArea || null,
          motivoRechazoOSuspension: raw.estado === 'ACTIVO' ? null : motivo || null,
          ...(raw.password.length > 0 ? { password: raw.password } : {}),
        };

        await this.api.invoke(actualizarPersonal, { id: miembro.id, body });
        this.mensajes.add({
          severity: 'success',
          summary: 'Personal actualizado',
          detail: `Se guardaron los cambios de ${body.nombre} ${body.apellidos}.`,
        });
      }

      this.dialogoFormularioAbierto.set(false);
      this.mostrarPassword.set(false);
      this.intentoEnvio.set(false);
      this.miembroEnEdicion.set(null);
      this.cambioPersonal.emit();
      await this.cargarPersonal();
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.aplicarErroresServidor(error);
    } finally {
      this.guardando.set(false);
    }
  }

  protected solicitarBaja(miembro: PersonalConMfaDto): void {
    if (this.esCuentaPropia(miembro)) {
      return;
    }
    this.personalParaBaja.set(miembro);
  }

  protected cerrarBaja(): void {
    if (!this.dandoDeBaja()) {
      this.personalParaBaja.set(null);
    }
  }

  protected async confirmarBaja(): Promise<void> {
    const miembro = this.personalParaBaja();
    if (!miembro || this.esCuentaPropia(miembro) || this.dandoDeBaja()) {
      return;
    }

    this.dandoDeBaja.set(true);
    try {
      await this.api.invoke(darDeBajaPersonal, { id: miembro.id });
      this.personalParaBaja.set(null);
      this.mensajes.add({
        severity: 'success',
        summary: 'Personal dado de baja',
        detail: `La cuenta de ${miembro.nombre} ${miembro.apellidos} pasó a estado INACTIVO.`,
      });
      this.cambioPersonal.emit();
      await this.cargarPersonal();
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.mensajes.add({
        severity: 'error',
        summary: 'No se pudo dar de baja al colaborador',
        detail: mensajeDeError(error, 'Intenta nuevamente.'),
      });
    } finally {
      this.dandoDeBaja.set(false);
    }
  }

  protected solicitarResetMfa(miembro: PersonalConMfaDto): void {
    if (!this.puedeReiniciarMfa(miembro)) {
      return;
    }
    this.resetCompletado.set(false);
    this.instruccionesCopiadas.set(false);
    this.personalParaReset.set(miembro);
  }

  protected cerrarResetMfa(): void {
    if (!this.reiniciandoMfa()) {
      this.personalParaReset.set(null);
      this.resetCompletado.set(false);
      this.instruccionesCopiadas.set(false);
    }
  }

  protected async confirmarResetMfa(): Promise<void> {
    const miembro = this.personalParaReset();
    if (!miembro || !this.puedeReiniciarMfa(miembro) || this.reiniciandoMfa()) {
      return;
    }

    this.reiniciandoMfa.set(true);
    try {
      await this.api.invoke(mfaResetUsuario, { id: miembro.id });

      const mfaReiniciado: EstadoMfaPersonalDto = {
        habilitado: false,
        bloqueadoHasta: null,
        fechaActivacion: null,
      };
      this.personal.update((lista) =>
        lista.map((item) => (item.id === miembro.id ? { ...item, mfa: mfaReiniciado } : item)),
      );
      this.personalParaReset.set({ ...miembro, mfa: mfaReiniciado });
      this.resetCompletado.set(true);
      this.instruccionesCopiadas.set(false);

      this.mensajes.add({
        severity: 'success',
        summary: 'MFA reiniciado',
        detail: `Se reinició el MFA de ${miembro.nombre} ${miembro.apellidos}. Deberá enrolarse en su próximo acceso.`,
      });
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.mensajes.add({
        severity: 'error',
        summary: 'No se pudo reiniciar el MFA',
        detail: mensajeDeError(error, 'Intenta nuevamente.'),
      });
    } finally {
      this.reiniciandoMfa.set(false);
    }
  }

  protected async copiarInstruccionesReset(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      this.mensajes.add({
        severity: 'warn',
        summary: 'Portapapeles no disponible',
        detail: 'Copia manualmente las instrucciones mostradas en pantalla.',
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(this.instruccionesPostReset);
      this.instruccionesCopiadas.set(true);
    } catch {
      this.mensajes.add({
        severity: 'warn',
        summary: 'No se pudo copiar automáticamente',
        detail: 'Selecciona y copia manualmente las instrucciones.',
      });
    }
  }

  protected iniciales(usuario: Pick<PersonalConMfaDto, 'nombre' | 'apellidos'>): string {
    return `${usuario.nombre.charAt(0)}${usuario.apellidos.charAt(0)}`.toUpperCase();
  }

  protected etiquetaRol(rol: UsuarioPublicoDto['rol']): string {
    return rol === 'ADMIN' ? 'ADMIN' : rol === 'BIBLIOTECARIO' ? 'BIBLIOTECARIO' : rol;
  }

  protected claseEstado(estado: UsuarioPublicoDto['estado']): string {
    switch (estado) {
      case 'ACTIVO':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
      case 'SUSPENDIDO':
        return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600';
    }
  }

  private aplicarErroresServidor(error: unknown): void {
    const status = estadoHttpDeError(error);
    const mensajes = this.extraerMensajesServidor(error);

    if (status === 400 || status === 409) {
      const porCampo: Partial<Record<CampoPersonal, string>> = {};
      const generales: string[] = [];

      for (const texto of mensajes) {
        const campo = this.campoDeMensaje(texto);
        if (campo) {
          porCampo[campo] = porCampo[campo] ? `${porCampo[campo]} ${texto}` : texto;
        } else {
          generales.push(texto);
        }
      }

      this.erroresCampo.set(porCampo);

      if (generales.length > 0) {
        this.errorFormularioGeneral.set(generales.join(' '));
      } else if (Object.keys(porCampo).length === 0) {
        this.errorFormularioGeneral.set(
          mensajeDeError(error, 'Revisa los datos ingresados e intenta nuevamente.'),
        );
      }
      return;
    }

    const detalle = mensajeDeError(
      error,
      'No se pudieron guardar los cambios. Intenta nuevamente.',
    );
    this.errorFormularioGeneral.set(detalle);
    this.mensajes.add({
      severity: 'error',
      summary: 'No se pudo completar la operación',
      detail: detalle,
    });
  }

  private extraerMensajesServidor(error: unknown): string[] {
    if (typeof error !== 'object' || error === null) {
      return [];
    }
    const body = (error as Record<string, unknown>)['error'];
    if (typeof body !== 'object' || body === null) {
      return [];
    }
    const message = (body as Record<string, unknown>)['message'];
    if (Array.isArray(message)) {
      return message.map((item) => String(item).trim()).filter((item) => item.length > 0);
    }
    if (typeof message === 'string' && message.trim().length > 0) {
      return [message.trim()];
    }
    return [];
  }

  private campoDeMensaje(mensaje: string): CampoPersonal | null {
    const mencionaCorreo = /correo|email/i.test(mensaje);
    const mencionaMatricula = /matr[ií]cula|identificador/i.test(mensaje);

    if (mencionaCorreo && mencionaMatricula) {
      return null;
    }
    if (mencionaCorreo) {
      return 'email';
    }
    if (mencionaMatricula) {
      return 'matriculaOIdentificador';
    }
    if (/contrase[ñn]a|password/i.test(mensaje)) {
      return 'password';
    }
    if (/apellido/i.test(mensaje)) {
      return 'apellidos';
    }
    if (/nombre/i.test(mensaje)) {
      return 'nombre';
    }
    if (/tel[eé]fono/i.test(mensaje)) {
      return 'telefono';
    }
    if (/\brol\b/i.test(mensaje)) {
      return 'rol';
    }
    if (/estado/i.test(mensaje)) {
      return 'estado';
    }
    if (/carrera|[aá]rea/i.test(mensaje)) {
      return 'carreraOArea';
    }
    if (/motivo/i.test(mensaje)) {
      return 'motivoRechazoOSuspension';
    }
    return null;
  }
}
