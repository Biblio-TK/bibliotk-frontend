import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CheckboxModule } from 'primeng/checkbox';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../../core/auth/auth.service';
import { MFA_QR_GENERATOR } from '../../../core/auth/mfa-qr.token';
import {
  codigoDeError,
  estadoHttpDeError,
  mensajeDeError,
} from '../../../core/services/api-error.util';
import { ThemeService } from '../../../core/theme/theme.service';
import { environment } from '../../../../environments/environment';

export type LoginStep = 'CREDENCIALES' | 'MFA_VERIFICAR' | 'MFA_ENROLAR' | 'MFA_RESPALDO';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, Ripple, CheckboxModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly generarQr = inject(MFA_QR_GENERATOR);
  protected readonly themeService = inject(ThemeService);

  protected readonly showPassword = signal(false);
  protected readonly isLoading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  /** Aviso cuando el sistema cerró la sesión (`/login?sesion=expirada|revocada|cuenta-inactiva`). */
  protected readonly avisoSesion = signal<string | null>(null);
  protected readonly isProduction = environment.production;

  protected readonly step = signal<LoginStep>('CREDENCIALES');
  protected readonly usarCodigoRespaldo = signal(false);
  protected readonly mfaBloqueado = signal(false);
  protected readonly enrolamientoCargando = signal(false);
  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly secretoBase32 = signal<string | null>(null);
  protected readonly secretoCopiado = signal(false);
  protected readonly codigosRespaldo = signal<string[]>([]);
  protected readonly codigosCopiados = signal(false);
  protected readonly pendingRedirectRole = signal<'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR' | null>(
    null,
  );

  protected readonly robotArtSrc = computed(() => '/images/login-robot.png');

  protected readonly quickRoles = [
    { key: 'admin' as const, label: 'Admin' },
    { key: 'bibliotecario' as const, label: 'Bibliotecario' },
    { key: 'lector' as const, label: 'Lector' },
  ];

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

  protected readonly mfaVerifyForm = new FormGroup({
    codigo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^\d{6}$/)],
    }),
    codigoRespaldo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(20)],
    }),
  });

  protected readonly mfaActivateForm = new FormGroup({
    codigo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\d{6}$/)],
    }),
  });

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      const user = this.authService.currentUser();
      const target = this.authService.getRedirectUrlForRole(user?.rol);
      this.router.navigate([target], { replaceUrl: true });
      return;
    }

    const motivoCierre = this.route.snapshot.queryParamMap.get('sesion');
    if (motivoCierre === 'expirada') {
      this.avisoSesion.set('Tu sesión expiró. Inicia sesión nuevamente.');
    } else if (motivoCierre === 'revocada') {
      this.avisoSesion.set('Tu sesión se cerró desde otro dispositivo.');
    } else if (motivoCierre === 'cuenta-inactiva') {
      this.avisoSesion.set(
        'Tu cuenta ya no está activa. Si crees que es un error, acude a la biblioteca.',
      );
    }

    if (this.route.snapshot.queryParamMap.get('passwordRestablecida') === '1') {
      this.successMessage.set(
        'Tu contraseña ha sido restablecida correctamente. Ya puedes iniciar sesión.',
      );
    }
  }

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
    this.successMessage.set(null);
  }

  protected async onSubmit(): Promise<void> {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    const { identifier, password, rememberMe } = this.loginForm.getRawValue();
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    try {
      const response = await this.authService.login({ identifier, password }, rememberMe);

      if (response.mfaRequired) {
        this.mfaVerifyForm.reset({ codigo: '', codigoRespaldo: '' });
        this.usarCodigoRespaldo.set(false);
        this.mfaBloqueado.set(false);
        this.step.set('MFA_VERIFICAR');
        return;
      }

      if (response.mfaSetupRequired) {
        this.mfaActivateForm.reset({ codigo: '' });
        this.mfaBloqueado.set(false);
        this.step.set('MFA_ENROLAR');
        await this.cargarSetupMfa();
        return;
      }

      await this.redirigirTrasLogin(response.user?.rol);
    } catch (err: unknown) {
      const message = mensajeDeError(
        err,
        'Credenciales inválidas. Verifica tu correo o contraseña.',
      );
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  protected alternarMetodoVerificacion(): void {
    this.usarCodigoRespaldo.update((val) => !val);
    this.mfaVerifyForm.reset({ codigo: '', codigoRespaldo: '' });
    this.errorMessage.set(null);
  }

  protected async onSubmitMfaVerify(): Promise<void> {
    if (this.mfaBloqueado()) {
      return;
    }

    const usarRespaldo = this.usarCodigoRespaldo();
    const codigo = this.mfaVerifyForm.controls.codigo.value.trim();
    const codigoRespaldo = this.mfaVerifyForm.controls.codigoRespaldo.value.trim();

    if (usarRespaldo) {
      if (!codigoRespaldo || codigoRespaldo.length > 20) {
        this.mfaVerifyForm.controls.codigoRespaldo.markAsTouched();
        this.errorMessage.set('Ingresa un código de respaldo válido.');
        return;
      }
    } else if (!/^\d{6}$/.test(codigo)) {
      this.mfaVerifyForm.controls.codigo.markAsTouched();
      this.errorMessage.set('Ingresa el código TOTP de 6 dígitos.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const response = await this.authService.completeMfaLogin(
        usarRespaldo ? { codigoRespaldo } : { codigo },
      );
      await this.redirigirTrasLogin(response.user?.rol);
    } catch (err: unknown) {
      this.manejarErrorMfa(err, 'Código de verificación inválido.');
    } finally {
      this.isLoading.set(false);
    }
  }

  protected async cargarSetupMfa(): Promise<void> {
    this.enrolamientoCargando.set(true);
    this.errorMessage.set(null);
    this.qrDataUrl.set(null);
    this.secretoBase32.set(null);
    this.secretoCopiado.set(false);

    try {
      const setup = await this.authService.startMfaSetup();
      const dataUrl = await this.generarQr(setup.otpauthUri, {
        width: 220,
        margin: 1,
      });
      this.secretoBase32.set(setup.secretoBase32);
      this.qrDataUrl.set(dataUrl);
    } catch (err: unknown) {
      this.manejarErrorMfa(err, 'No fue posible preparar el código QR de enrolamiento.');
    } finally {
      this.enrolamientoCargando.set(false);
    }
  }

  protected async onSubmitMfaActivate(): Promise<void> {
    if (this.mfaBloqueado()) {
      return;
    }

    const codigo = this.mfaActivateForm.controls.codigo.value.trim();
    if (!/^\d{6}$/.test(codigo)) {
      this.mfaActivateForm.controls.codigo.markAsTouched();
      this.errorMessage.set('Ingresa el código TOTP de 6 dígitos para activar tu MFA.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    try {
      const response = await this.authService.activateMfa(codigo);
      this.codigosRespaldo.set(response.codigosRespaldo);
      this.codigosCopiados.set(false);
      this.pendingRedirectRole.set(response.user?.rol ?? null);
      this.step.set('MFA_RESPALDO');
    } catch (err: unknown) {
      this.manejarErrorMfa(err, 'Código de verificación inválido. Verifica el código actual.');
    } finally {
      this.isLoading.set(false);
    }
  }

  protected async copiarSecreto(): Promise<void> {
    const secreto = this.secretoBase32();
    if (!secreto || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(secreto);
      this.secretoCopiado.set(true);
    } catch {
      // Ignorar si el navegador bloquea acceso al portapapeles
    }
  }

  protected async copiarCodigosRespaldo(): Promise<void> {
    const codigos = this.codigosRespaldo();
    if (codigos.length === 0 || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(codigos.join('\n'));
      this.codigosCopiados.set(true);
    } catch {
      // Ignorar si el navegador bloquea acceso al portapapeles
    }
  }

  protected descargarCodigosRespaldo(): void {
    const codigos = this.codigosRespaldo();
    if (codigos.length === 0 || typeof document === 'undefined') {
      return;
    }

    const contenido = [
      'BIBLIO-TK · CÓDIGOS DE RESPALDO MFA',
      'Guarda estos códigos en un lugar seguro. Cada uno es de un solo uso.',
      '',
      ...codigos.map((codigo, index) => `${index + 1}. ${codigo}`),
      '',
    ].join('\n');

    const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'biblio-tk-codigos-respaldo-mfa.txt';
    enlace.click();
    URL.revokeObjectURL(url);
  }

  protected async confirmarRespaldoYContinuar(): Promise<void> {
    const rol = this.pendingRedirectRole();
    this.codigosRespaldo.set([]);
    this.pendingRedirectRole.set(null);
    await this.redirigirTrasLogin(rol);
  }

  protected cancelarFlujoMfa(): void {
    if (typeof this.authService.clearPendingMfa === 'function') {
      this.authService.clearPendingMfa();
    }
    this.step.set('CREDENCIALES');
    this.usarCodigoRespaldo.set(false);
    this.mfaBloqueado.set(false);
    this.qrDataUrl.set(null);
    this.secretoBase32.set(null);
    this.secretoCopiado.set(false);
    this.codigosRespaldo.set([]);
    this.codigosCopiados.set(false);
    this.pendingRedirectRole.set(null);
    this.errorMessage.set(null);
    this.mfaVerifyForm.reset({ codigo: '', codigoRespaldo: '' });
    this.mfaActivateForm.reset({ codigo: '' });
  }

  private manejarErrorMfa(err: unknown, fallback: string): void {
    const code = codigoDeError(err);
    const status = estadoHttpDeError(err);

    if (code === 'MFA_LOCKED') {
      this.mfaBloqueado.set(true);
      this.errorMessage.set(
        mensajeDeError(
          err,
          'Verificación MFA bloqueada temporalmente por demasiados intentos fallidos.',
        ),
      );
      return;
    }

    if (status === 429) {
      this.errorMessage.set(
        'Demasiados intentos en poco tiempo. Espera un momento antes de volver a intentarlo.',
      );
      return;
    }

    const pendingToken =
      typeof this.authService.pendingMfaToken === 'function'
        ? this.authService.pendingMfaToken()
        : 'active';

    if (status === 401 && !pendingToken) {
      this.cancelarFlujoMfa();
      this.errorMessage.set('Tu sesión de verificación expiró. Inicia sesión nuevamente.');
      return;
    }

    this.errorMessage.set(mensajeDeError(err, fallback));
  }

  private async redirigirTrasLogin(
    rol?: 'ADMIN' | 'BIBLIOTECARIO' | 'LECTOR' | null,
  ): Promise<void> {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    const destino =
      returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//')
        ? returnUrl
        : this.authService.getRedirectUrlForRole(rol);
    await this.router.navigateByUrl(destino);
  }
}
