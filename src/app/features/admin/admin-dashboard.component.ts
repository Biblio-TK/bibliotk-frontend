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
import { AuthService } from '../../core/auth/auth.service';
import { GestionMultasService } from '../multas/services/gestion-multas.service';
import { DictamenDialogComponent } from '../usuarios/components/dictamen-dialog/dictamen-dialog.component';
import {
  type AccionDictamen,
  DictamenUsuariosService,
} from '../usuarios/services/dictamen-usuarios.service';

const SOLICITUDES_VISIBLES = 5;
import { ConfiguracionTarifasComponent } from '../multas/configuracion-tarifas.component';

interface AuditLog {
  id: string;
  modulo: string;
  accion: string;
  usuario: string;
  ip: string;
  fecha: string;
}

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

  protected readonly auditLogs = signal<AuditLog[]>([
    {
      id: 'log-1',
      modulo: 'AUTH',
      accion: 'INICIO_SESION_EXITOSO',
      usuario: 'admin@bibliotk.utt.edu.mx',
      ip: '127.0.0.1',
      fecha: 'Hace unos momentos',
    },
    {
      id: 'log-2',
      modulo: 'CIRCULACION',
      accion: 'PRESTAMO_REGISTRADO',
      usuario: 'bibliotecario@bibliotk.utt.edu.mx',
      ip: '192.168.1.45',
      fecha: 'Hace 24 minutos',
    },
    {
      id: 'log-3',
      modulo: 'SISTEMA',
      accion: 'INICIALIZACION_BD',
      usuario: 'SISTEMA_FLYWAY',
      ip: '127.0.0.1',
      fecha: 'Hoy, 08:00 AM',
    },
  ]);

  protected onLogout(): void {
    this.authService.logout();
  }
}
