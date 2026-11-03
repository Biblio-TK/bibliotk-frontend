import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../core/auth/auth.service';

interface CirculationMovement {
  id: string;
  matricula: string;
  usuario: string;
  libro: string;
  tipo: 'ENTREGA' | 'DEVOLUCION';
  hora: string;
  estado: 'A_TIEMPO' | 'CON_RETRASO';
}

@Component({
  selector: 'app-bibliotecario-dashboard',
  standalone: true,
  imports: [RouterLink, ReactiveFormsModule, ButtonModule, Ripple],
  templateUrl: './bibliotecario-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BibliotecarioDashboardComponent {
  private readonly authService = inject(AuthService);

  protected readonly user = this.authService.currentUser;
  protected readonly currentYear = new Date().getFullYear();

  protected readonly circulationForm = new FormGroup({
    matricula: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    codigoEjemplar: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected readonly successMessage = signal<string | null>(null);

  protected readonly movements = signal<CirculationMovement[]>([
    {
      id: 'mov-1',
      matricula: '20260001',
      usuario: 'Carlos Eduardo Ramírez',
      libro: 'Clean Code: A Handbook of Agile Software Craftsmanship',
      tipo: 'ENTREGA',
      hora: '10:45 AM',
      estado: 'A_TIEMPO',
    },
    {
      id: 'mov-2',
      matricula: '20260045',
      usuario: 'Sofía Valenzuela Morales',
      libro: 'Design Patterns: Elements of Reusable Object-Oriented Software',
      tipo: 'DEVOLUCION',
      hora: '10:15 AM',
      estado: 'A_TIEMPO',
    },
    {
      id: 'mov-3',
      matricula: '20260089',
      usuario: 'Jesús Daniel Ortiz Rivas',
      libro: 'Introduction to Algorithms (CLRS)',
      tipo: 'DEVOLUCION',
      hora: '09:20 AM',
      estado: 'CON_RETRASO',
    },
  ]);

  protected registerLoan(): void {
    if (this.circulationForm.invalid) {
      this.circulationForm.markAllAsTouched();
      return;
    }

    const { matricula, codigoEjemplar } = this.circulationForm.getRawValue();

    this.movements.update((list) => [
      {
        id: `mov-${Date.now()}`,
        matricula,
        usuario: 'Lector Activo',
        libro: `Ejemplar [${codigoEjemplar}]`,
        tipo: 'ENTREGA',
        hora: 'Justo ahora',
        estado: 'A_TIEMPO',
      },
      ...list,
    ]);

    this.successMessage.set(
      `Préstamo registrado exitosamente para la matrícula ${matricula}. Devolución programada a 14 días.`,
    );
    this.circulationForm.reset();

    setTimeout(() => this.successMessage.set(null), 5000);
  }

  protected onLogout(): void {
    this.authService.logout();
  }
}
