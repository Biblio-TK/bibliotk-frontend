import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { Api } from '../../core/api/api';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { obtenerKpisUsuarios } from '../../core/api/fn/usuarios/obtener-kpis-usuarios';
import type { KpisUsuariosDto } from '../../core/api/models/kpis-usuarios-dto';
import type { UsuarioConCredencialDto } from '../../core/api/models/usuario-con-credencial-dto';
import type { UsuarioPublicoDto } from '../../core/api/models/usuario-publico-dto';
import { AuthService } from '../../core/auth/auth.service';
import { MfaStepUpService } from '../../core/auth/mfa-step-up.service';
import { ThemeToggleComponent } from '../../shared/components/theme-toggle/theme-toggle.component';
import { MfaSeguridadCardComponent } from '../auth/components/mfa-seguridad-card/mfa-seguridad-card.component';
import { PreguntaSeguridadCardComponent } from '../auth/components/pregunta-seguridad-card/pregunta-seguridad-card.component';
import { SesionesActivasComponent } from '../auth/components/sesiones-activas/sesiones-activas.component';
import { ConfiguracionTarifasComponent } from '../multas/configuracion-tarifas.component';
import { GestionMultasService } from '../multas/services/gestion-multas.service';
import { DictamenDialogComponent } from '../usuarios/components/dictamen-dialog/dictamen-dialog.component';
import {
  type AccionDictamen,
  DictamenUsuariosService,
} from '../usuarios/services/dictamen-usuarios.service';
import { AuditoriaLogsComponent } from './components/auditoria-logs/auditoria-logs.component';
import { PersonalAdminComponent } from './components/personal-admin/personal-admin.component';

const SOLICITUDES_VISIBLES = 5;

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    ButtonModule,
    Ripple,
    TagModule,
    ToastModule,
    ConfiguracionTarifasComponent,
    DictamenDialogComponent,
    AuditoriaLogsComponent,
    MfaSeguridadCardComponent,
    PreguntaSeguridadCardComponent,
    SesionesActivasComponent,
    PersonalAdminComponent,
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

  ngOnInit(): void {
    void this.cargarPanel();
  }

  protected async cargarPanel(): Promise<void> {
    await Promise.all([
      this.cargarKpis(),
      this.cargarSolicitudes(),
      this.cargarAcervo(),
      this.multas.cargarResumen(),
    ]);
  }

  protected async alCambiarPersonal(): Promise<void> {
    await this.cargarKpis();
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

  protected onLogout(): void {
    this.authService.logout();
  }
}
