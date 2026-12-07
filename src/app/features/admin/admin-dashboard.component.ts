import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { Ripple } from 'primeng/ripple';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { Api } from '../../core/api/api';
import { mfaResetUsuario } from '../../core/api/fn/auth-mfa/mfa-reset-usuario';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { listarPersonal } from '../../core/api/fn/usuarios/listar-personal';
import { obtenerKpisUsuarios } from '../../core/api/fn/usuarios/obtener-kpis-usuarios';
import type { KpisUsuariosDto } from '../../core/api/models/kpis-usuarios-dto';
import type { UsuarioConCredencialDto } from '../../core/api/models/usuario-con-credencial-dto';
import type { UsuarioPublicoDto } from '../../core/api/models/usuario-publico-dto';
import { AuthService } from '../../core/auth/auth.service';
import { MfaStepUpService } from '../../core/auth/mfa-step-up.service';
import { esCancelacionMfa, mensajeDeError } from '../../core/services/api-error.util';
import { ThemeToggleComponent } from '../../shared/components/theme-toggle/theme-toggle.component';
import { BloquearCierreDialogoDirective } from '../../shared/directives/bloquear-cierre-dialogo.directive';
import { MfaSeguridadCardComponent } from '../auth/components/mfa-seguridad-card/mfa-seguridad-card.component';
import { ConfiguracionTarifasComponent } from '../multas/configuracion-tarifas.component';
import { GestionMultasService } from '../multas/services/gestion-multas.service';
import { DictamenDialogComponent } from '../usuarios/components/dictamen-dialog/dictamen-dialog.component';
import {
  type AccionDictamen,
  DictamenUsuariosService,
} from '../usuarios/services/dictamen-usuarios.service';
import { AuditoriaLogsComponent } from './components/auditoria-logs/auditoria-logs.component';

const SOLICITUDES_VISIBLES = 5;
const LIMITE_PERSONAL = 20;

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    ButtonModule,
    DialogModule,
    Ripple,
    TagModule,
    ToastModule,
    ConfiguracionTarifasComponent,
    DictamenDialogComponent,
    AuditoriaLogsComponent,
    MfaSeguridadCardComponent,
    BloquearCierreDialogoDirective,
    ThemeToggleComponent,
  ],
  templateUrl: './admin-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardComponent implements OnInit {
  private readonly authService = inject(AuthService);

  protected readonly user = this.authService.currentUser;
  protected readonly currentYear = new Date().getFullYear();

  private readonly api = inject(Api);
  private readonly dictamen = inject(DictamenUsuariosService);
  private readonly multas = inject(GestionMultasService);
  private readonly mensajes = inject(MessageService);
  protected readonly mfaStepUp = inject(MfaStepUpService);

  protected readonly kpis = signal<KpisUsuariosDto | null>(null);
  protected readonly pendientes = signal<number | null>(null);
  protected readonly librosRegistrados = signal<number | null>(null);
  protected readonly resumenMultas = this.multas.resumen;
  protected readonly solicitudes = signal<UsuarioConCredencialDto[]>([]);
  protected readonly errorSolicitudes = signal<boolean>(false);
  protected readonly enDictamen = signal<UsuarioConCredencialDto | null>(null);
  protected readonly accionDictamen = signal<AccionDictamen | null>(null);
  protected readonly procesandoId = this.dictamen.procesandoId;

  protected readonly personal = signal<UsuarioPublicoDto[]>([]);
  protected readonly cargandoPersonal = signal<boolean>(false);
  protected readonly errorPersonal = signal<boolean>(false);
  protected readonly busquedaPersonal = signal<string>('');
  protected readonly personalParaReset = signal<UsuarioPublicoDto | null>(null);
  protected readonly reiniciandoMfa = signal<boolean>(false);

  ngOnInit(): void {
    void this.cargarPanel();
  }

  protected async cargarPanel(): Promise<void> {
    await Promise.all([
      this.cargarKpis(),
      this.cargarSolicitudes(),
      this.cargarAcervo(),
      this.cargarPersonal(),
      this.multas.cargarResumen(),
    ]);
  }

  protected onBusquedaPersonal(event: Event): void {
    this.busquedaPersonal.set((event.target as HTMLInputElement).value);
  }

  protected async buscarPersonal(): Promise<void> {
    await this.cargarPersonal();
  }

  protected solicitarResetMfa(miembro: UsuarioPublicoDto): void {
    if (miembro.id === this.user()?.id) {
      return;
    }
    this.personalParaReset.set(miembro);
  }

  protected cerrarResetMfa(): void {
    if (!this.reiniciandoMfa()) {
      this.personalParaReset.set(null);
    }
  }

  protected async confirmarResetMfa(): Promise<void> {
    const miembro = this.personalParaReset();
    if (!miembro || miembro.id === this.user()?.id || this.reiniciandoMfa()) {
      return;
    }

    this.reiniciandoMfa.set(true);
    try {
      await this.api.invoke(mfaResetUsuario, { id: miembro.id });
      this.personalParaReset.set(null);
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

  protected dictaminar(usuario: UsuarioConCredencialDto, accion: AccionDictamen): void {
    this.enDictamen.set(usuario);
    this.accionDictamen.set(accion);
  }

  protected cerrarDictamen(): void {
    this.enDictamen.set(null);
    this.accionDictamen.set(null);
  }

  protected async alResolverDictamen(): Promise<void> {
    this.cerrarDictamen();
    await Promise.all([this.cargarKpis(), this.cargarSolicitudes()]);
  }

  protected numero(valor: number | null | undefined): string {
    return valor === null || valor === undefined
      ? '—'
      : new Intl.NumberFormat('es-MX').format(valor);
  }

  protected moneda(valor: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(valor);
  }

  protected iniciales(usuario: Pick<UsuarioPublicoDto, 'nombre' | 'apellidos'>): string {
    return `${usuario.nombre.charAt(0)}${usuario.apellidos.charAt(0)}`.toUpperCase();
  }

  protected fecha(fechaIso: string): string {
    const fecha = new Date(fechaIso);
    return Number.isNaN(fecha.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(fecha);
  }

  private async cargarKpis(): Promise<void> {
    try {
      this.kpis.set(await this.api.invoke(obtenerKpisUsuarios, {}));
    } catch {
      this.kpis.set(null);
    }
  }

  private async cargarSolicitudes(): Promise<void> {
    try {
      const respuesta = await this.dictamen.listarSolicitudes(1);
      this.solicitudes.set(respuesta.data.slice(0, SOLICITUDES_VISIBLES));
      this.pendientes.set(respuesta.meta.totalItems);
      this.errorSolicitudes.set(false);
    } catch {
      this.solicitudes.set([]);
      this.pendientes.set(null);
      this.errorSolicitudes.set(true);
    }
  }

  private async cargarAcervo(): Promise<void> {
    try {
      const respuesta = await this.api.invoke(getBooksInventory, { page: 1, limit: 1 });
      this.librosRegistrados.set(respuesta.meta.totalItems);
    } catch {
      this.librosRegistrados.set(null);
    }
  }

  protected irASeccionMfa(): void {
    if (typeof document !== 'undefined') {
      document.getElementById('mfa-seguridad-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }

  protected async cargarPersonal(): Promise<void> {
    this.cargandoPersonal.set(true);
    this.errorPersonal.set(false);
    try {
      const search = this.busquedaPersonal().trim();
      const respuesta = await this.api.invoke(listarPersonal, {
        page: 1,
        limit: LIMITE_PERSONAL,
        ...(search ? { search } : {}),
      });
      this.personal.set(Array.isArray(respuesta?.data) ? respuesta.data : []);
    } catch {
      this.personal.set([]);
      this.errorPersonal.set(true);
    } finally {
      this.cargandoPersonal.set(false);
    }
  }

  protected onLogout(): void {
    this.authService.logout();
  }
}
