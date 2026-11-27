import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { TagModule } from 'primeng/tag';
import { AuthService } from '../../core/auth/auth.service';
import { AuditoriaLogsComponent } from './components/auditoria-logs/auditoria-logs.component';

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

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [RouterLink, ButtonModule, Ripple, TagModule, AuditoriaLogsComponent],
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
