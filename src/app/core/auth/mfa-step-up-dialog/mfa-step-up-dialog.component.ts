import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { BloquearCierreDialogoDirective } from '../../../shared/directives/bloquear-cierre-dialogo.directive';
import { MfaStepUpService } from '../mfa-step-up.service';

@Component({
  selector: 'app-mfa-step-up-dialog',
  standalone: true,
  imports: [DialogModule, BloquearCierreDialogoDirective, ReactiveFormsModule],
  templateUrl: './mfa-step-up-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MfaStepUpDialogComponent {
  protected readonly stepUp = inject(MfaStepUpService);

  protected readonly usarCodigoRespaldo = signal(false);
  protected readonly errorValidacionLocal = signal<string | null>(null);
  protected readonly esModoNoConfigurado = computed(() => {
    const bloqueo = this.stepUp.bloqueoNoConfigurado?.() ?? null;
    return bloqueo !== null && !this.stepUp.solicitudActiva();
  });

  protected readonly form = new FormGroup({
    codigo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^\d{6}$/)],
    }),
    codigoRespaldo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(20)],
    }),
  });

  constructor() {
    effect(() => {
      this.stepUp.solicitudActiva();
      this.usarCodigoRespaldo.set(false);
      this.errorValidacionLocal.set(null);
      this.form.reset({ codigo: '', codigoRespaldo: '' });
    });
  }

  protected alternarMetodo(): void {
    this.usarCodigoRespaldo.update((val) => !val);
    this.errorValidacionLocal.set(null);
    this.form.reset({ codigo: '', codigoRespaldo: '' });
  }

  protected cancelar(): void {
    if (!this.stepUp.visible() || this.stepUp.verificando()) {
      return;
    }
    this.errorValidacionLocal.set(null);
    if (this.esModoNoConfigurado()) {
      this.stepUp.cerrarAvisoNoConfigurado?.();
      return;
    }
    this.stepUp.cancelar();
  }

  protected async irAConfigurarMfa(): Promise<void> {
    this.errorValidacionLocal.set(null);
    await this.stepUp.irAConfigurarMfa?.();
  }

  protected async autorizar(): Promise<void> {
    if (this.stepUp.verificando() || this.stepUp.bloqueado()) {
      return;
    }

    const usarRespaldo = this.usarCodigoRespaldo();
    const codigo = this.form.controls.codigo.value.trim();
    const codigoRespaldo = this.form.controls.codigoRespaldo.value.trim();

    if (usarRespaldo) {
      if (!codigoRespaldo || codigoRespaldo.length > 20) {
        this.form.controls.codigoRespaldo.markAsTouched();
        this.errorValidacionLocal.set('Ingresa un código de respaldo válido.');
        return;
      }
    } else if (!/^\d{6}$/.test(codigo)) {
      this.form.controls.codigo.markAsTouched();
      this.errorValidacionLocal.set('Ingresa el código TOTP de 6 dígitos.');
      return;
    }

    this.errorValidacionLocal.set(null);
    await this.stepUp.confirmar(usarRespaldo ? { codigoRespaldo } : { codigo });
  }
}
