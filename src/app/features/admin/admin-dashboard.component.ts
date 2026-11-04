import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { TagModule } from 'primeng/tag';
import { AuthService } from '../../core/auth/auth.service';

interface PendingUser {
  id: string;
  nombre: string;
  matricula: string;
  carrera: string;
  email: string;
  fecha: string;
}

interface SystemConfig {
  clave: string;
  valor: string;
  descripcion: string;
}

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
  imports: [RouterLink, ButtonModule, Ripple, TagModule],
  templateUrl: './admin-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardComponent {
  private readonly authService = inject(AuthService);

  protected readonly user = this.authService.currentUser;
  protected readonly currentYear = new Date().getFullYear();

  protected readonly pendingUsers = signal<PendingUser[]>([
    {
      id: '1',
      nombre: 'Mariana Gómez Lozano',
      matricula: '20260105',
      carrera: 'Ingeniería en Tecnologías de la Información',
      email: 'mariana.gomez@alumnos.utt.edu.mx',
      fecha: 'Hoy, 10:14 AM',
    },
    {
      id: '2',
      nombre: 'Dr. Roberto Peña Santos',
      matricula: 'DOC-0412',
      carrera: 'División de Posgrado e Investigación',
      email: 'roberto.pena@utt.edu.mx',
      fecha: 'Hoy, 09:30 AM',
    },
    {
      id: '3',
      nombre: 'Alan Patricio Silva Vega',
      matricula: '20260210',
      carrera: 'Ingeniería Mecatrónica',
      email: 'alan.silva@alumnos.utt.edu.mx',
      fecha: 'Ayer, 04:45 PM',
    },
  ]);

  protected readonly systemConfigs = signal<SystemConfig[]>([
    {
      clave: 'MONTO_MULTA_DIARIA',
      valor: '$15.00 MXN',
      descripcion: 'Cargo por cada día de retraso en devolución de ejemplar.',
    },
    {
      clave: 'DIAS_PRESTAMO_DEFAULT',
      valor: '14 días (Lector) / 30 días (Admin)',
      descripcion: 'Plazo oficial para préstamos de circulación.',
    },
    {
      clave: 'MAX_LIBROS_DEFAULT',
      valor: '3 libros (Lector) / 10 libros (Admin)',
      descripcion: 'Límite de ejemplares físicos simultáneos.',
    },
    {
      clave: 'MAX_RENOVACIONES',
      valor: '2 renovaciones',
      descripcion: 'Límite máximo permitido en línea sin sanción.',
    },
  ]);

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

  protected approveUser(id: string): void {
    this.pendingUsers.update((list) => list.filter((u) => u.id !== id));
  }

  protected rejectUser(id: string): void {
    this.pendingUsers.update((list) => list.filter((u) => u.id !== id));
  }

  protected onLogout(): void {
    this.authService.logout();
  }
}
