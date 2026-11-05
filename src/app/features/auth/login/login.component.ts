import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../../core/auth/auth.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, Ripple, InputTextModule, CheckboxModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly showPassword = signal(false);
  protected readonly isLoading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly isProduction = environment.production;

  protected readonly quickRoles = [
    { key: 'admin' as const, label: 'Admin' },
    { key: 'bibliotecario' as const, label: 'Bibliotecario' },
    { key: 'lector' as const, label: 'Lector' },
  ];

  protected onCardPointerMove(event: PointerEvent): void {
    const card = event.currentTarget as HTMLElement;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    card.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      const user = this.authService.currentUser();
      const target = this.authService.getRedirectUrlForRole(user?.rol);
      this.router.navigate([target], { replaceUrl: true });
    }
  }

  protected readonly loginForm = new FormGroup({
    identifier: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3)],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(4)],
    }),
    rememberMe: new FormControl(true, { nonNullable: true }),
  });

  protected togglePasswordVisibility(): void {
    this.showPassword.update((val) => !val);
  }

  /**
   * Atajos rápidos para probar los usuarios del seed en el entorno local
   */
  protected fillQuickCredentials(role: 'admin' | 'bibliotecario' | 'lector'): void {
    const creds = {
      admin: { identifier: 'admin@bibliotk.utt.edu.mx', password: 'AdminBiblio2026!' },
      bibliotecario: {
        identifier: 'bibliotecario@bibliotk.utt.edu.mx',
        password: 'BiblioStaff2026!',
      },
      lector: { identifier: 'lector@bibliotk.utt.edu.mx', password: 'LectorBiblio2026!' },
    }[role];

    this.loginForm.patchValue({
      identifier: creds.identifier,
      password: creds.password,
    });
    this.errorMessage.set(null);
  }

  protected async onSubmit(): Promise<void> {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    const { identifier, password, rememberMe } = this.loginForm.getRawValue();
    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const response = await this.authService.login({ identifier, password }, rememberMe);
      const targetRoute = this.authService.getRedirectUrlForRole(response.user.rol);
      await this.router.navigate([targetRoute]);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Credenciales inválidas. Verifica tu correo o contraseña.';
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }
}
