import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../core/auth/auth.service';

interface ActiveLoan {
  id: string;
  titulo: string;
  autor: string;
  isbn: string;
  fechaPrestamo: string;
  fechaDevolucion: string;
  diasRestantes: number;
  renovacionesDisponibles: number;
}

@Component({
  selector: 'app-lector-dashboard',
  standalone: true,
  imports: [RouterLink, ButtonModule, Ripple],
  templateUrl: './lector-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LectorDashboardComponent {
  private readonly authService = inject(AuthService);

  protected readonly user = this.authService.currentUser;
  protected readonly currentYear = new Date().getFullYear();

  protected readonly renewalMessage = signal<string | null>(null);

  protected readonly activeLoans = signal<ActiveLoan[]>([
    {
      id: 'loan-1',
      titulo: 'Clean Code: A Handbook of Agile Software Craftsmanship',
      autor: 'Robert C. Martin',
      isbn: '978-0132350884',
      fechaPrestamo: '24 Octubre 2026',
      fechaDevolucion: '07 Noviembre 2026',
      diasRestantes: 4,
      renovacionesDisponibles: 1,
    },
    {
      id: 'loan-2',
      titulo: 'Designing Data-Intensive Applications',
      autor: 'Martin Kleppmann',
      isbn: '978-1449373320',
      fechaPrestamo: '28 Octubre 2026',
      fechaDevolucion: '11 Noviembre 2026',
      diasRestantes: 8,
      renovacionesDisponibles: 2,
    },
  ]);

  protected renewLoan(loanId: string): void {
    this.activeLoans.update((loans) =>
      loans.map((loan) => {
        if (loan.id === loanId && loan.renovacionesDisponibles > 0) {
          return {
            ...loan,
            diasRestantes: loan.diasRestantes + 14,
            fechaDevolucion: '21 Noviembre 2026',
            renovacionesDisponibles: loan.renovacionesDisponibles - 1,
          };
        }
        return loan;
      }),
    );

    this.renewalMessage.set('¡Préstamo renovado exitosamente por 14 días adicionales!');
    setTimeout(() => this.renewalMessage.set(null), 4500);
  }

  protected onLogout(): void {
    this.authService.logout();
  }
}
