import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MfaStepUpService, type SolicitudMfaStepUp } from '../mfa-step-up.service';
import { MfaStepUpDialogComponent } from './mfa-step-up-dialog.component';

describe('MfaStepUpDialogComponent', () => {
  const solicitudActiva = signal<SolicitudMfaStepUp | null>(null);
  const bloqueoNoConfigurado = signal<SolicitudMfaStepUp | null>(null);
  const visible = signal(false);
  const verificando = signal(false);
  const error = signal<string | null>(null);
  const bloqueado = signal(false);
  const confirmar = vi.fn().mockResolvedValue(undefined);
  const cancelar = vi.fn();
  const cerrarAvisoNoConfigurado = vi.fn();
  const irAConfigurarMfa = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    solicitudActiva.set({
      accion: 'MULTA_CONDONAR',
      recursoId: 'm-1',
      etiquetaAmigable: 'Condonar multa',
    });
    bloqueoNoConfigurado.set(null);
    visible.set(true);
    verificando.set(false);
    error.set(null);
    bloqueado.set(false);
    confirmar.mockClear();
    cancelar.mockClear();
    cerrarAvisoNoConfigurado.mockClear();
    irAConfigurarMfa.mockClear();

    TestBed.configureTestingModule({
      imports: [MfaStepUpDialogComponent],
      providers: [
        {
          provide: MfaStepUpService,
          useValue: {
            solicitudActiva,
            bloqueoNoConfigurado,
            visible,
            verificando,
            error,
            bloqueado,
            confirmar,
            cancelar,
            cerrarAvisoNoConfigurado,
            irAConfigurarMfa,
          },
        },
      ],
    });
  });

  it('muestra la etiqueta de la acción delicada y envía el código TOTP al autorizar', async () => {
    const fixture = TestBed.createComponent(MfaStepUpDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const texto = document.body.textContent ?? '';
    expect(texto).toContain('Condonar multa');

    const inputTotp = document.body.querySelector<HTMLInputElement>('#step-up-totp-code');
    expect(inputTotp).not.toBeNull();
    if (!inputTotp) return;

    inputTotp.value = '123456';
    inputTotp.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const form = inputTotp.closest('form');
    form?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(confirmar).toHaveBeenCalledWith({ codigo: '123456' });
  });

  it('permite alternar a código de respaldo, muestra errores/bloqueo y cancela al pulsar Cancelar', async () => {
    const fixture = TestBed.createComponent(MfaStepUpDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const btnAlternar = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Usar un código de respaldo'),
    );
    btnAlternar?.click();
    fixture.detectChanges();

    const inputRespaldo = document.body.querySelector<HTMLInputElement>('#step-up-backup-code');
    expect(inputRespaldo).not.toBeNull();
    if (inputRespaldo) {
      inputRespaldo.value = 'ABCDE-12345';
      inputRespaldo.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      inputRespaldo.closest('form')?.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      expect(confirmar).toHaveBeenCalledWith({ codigoRespaldo: 'ABCDE-12345' });
    }

    error.set('Verificación MFA bloqueada temporalmente.');
    bloqueado.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Verificación MFA bloqueada temporalmente.');
    const btnAutorizar = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Autorizar acción'),
    ) as HTMLButtonElement | undefined;
    expect(btnAutorizar?.disabled).toBe(true);

    const btnCancelar = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cancelar'),
    );
    btnCancelar?.click();
    expect(cancelar).toHaveBeenCalledTimes(1);
  });

  it('muestra aviso informativo sin input TOTP cuando MFA_NOT_CONFIGURED y navega a configurar MFA', async () => {
    solicitudActiva.set(null);
    bloqueoNoConfigurado.set({
      accion: 'LIBRO_BAJA',
      recursoId: 'lib-1',
      etiquetaAmigable: 'Dar de baja libro del catálogo',
    });

    const fixture = TestBed.createComponent(MfaStepUpDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.body.querySelector('#step-up-totp-code')).toBeNull();
    expect(document.body.querySelector('#step-up-backup-code')).toBeNull();
    expect(document.body.textContent).toContain('Dar de baja libro del catálogo');
    expect(document.body.textContent).toContain('autenticación de dos factores');

    const btnConfigurar = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ir a configurar MFA'),
    );
    btnConfigurar?.click();
    expect(irAConfigurarMfa).toHaveBeenCalledTimes(1);

    const btnCerrar = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cerrar'),
    );
    btnCerrar?.click();
    expect(cerrarAvisoNoConfigurado).toHaveBeenCalledTimes(1);
  });
});
