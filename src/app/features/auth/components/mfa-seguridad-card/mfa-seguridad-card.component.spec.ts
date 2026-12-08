import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { MFA_QR_GENERATOR } from '../../../../core/auth/mfa-qr.token';
import { MfaStepUpService } from '../../../../core/auth/mfa-step-up.service';
import { mfaActivate } from '../../../../core/api/fn/auth-mfa/mfa-activate';
import { mfaEstado } from '../../../../core/api/fn/auth-mfa/mfa-estado';
import { mfaRegenerarCodigosRespaldo } from '../../../../core/api/fn/auth-mfa/mfa-regenerar-codigos-respaldo';
import { mfaSetup } from '../../../../core/api/fn/auth-mfa/mfa-setup';
import { MfaCanceladoError } from '../../../../core/services/api-error.util';
import { MfaSeguridadCardComponent } from './mfa-seguridad-card.component';

describe('MfaSeguridadCardComponent', () => {
  const invoke = vi.fn();
  const generarQr = vi.fn().mockResolvedValue('data:image/png;base64,CARD_MOCK_QR');

  beforeEach(() => {
    invoke.mockReset();
    generarQr.mockClear();
  });

  it('permite enrolamiento voluntario completo (setup -> QR -> activate -> 10 códigos)', async () => {
    const codigos = Array.from({ length: 10 }, (_, idx) => `RES${idx}-ABCDE`);
    invoke
      .mockResolvedValueOnce({
        habilitado: false,
        obligatorio: false,
        aplicaARol: true,
        fechaActivacion: null,
        codigosRespaldoRestantes: 0,
      })
      .mockResolvedValueOnce({
        otpauthUri: 'otpauth://totp/Biblio-TK:staff?secret=JBSWY3DPEHPK3PXP',
        secretoBase32: 'JBSWY3DPEHPK3PXP',
      })
      .mockResolvedValueOnce({
        accessToken: 'jwt',
        tokenType: 'Bearer',
        expiresIn: 28800,
        codigosRespaldo: codigos,
      })
      .mockResolvedValueOnce({
        habilitado: true,
        obligatorio: true,
        aplicaARol: true,
        fechaActivacion: '2026-12-04T00:00:00.000Z',
        codigosRespaldoRestantes: 10,
      });

    TestBed.configureTestingModule({
      imports: [MfaSeguridadCardComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
      ],
    });

    const fixture = TestBed.createComponent(MfaSeguridadCardComponent);
    const stepUp = TestBed.inject(MfaStepUpService);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const raiz = fixture.nativeElement as HTMLElement;
    expect(raiz.textContent).toContain('Desactivado');
    expect(stepUp.mfaHabilitado()).toBe(false);

    const btnActivar = Array.from(raiz.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Activar MFA (TOTP)'),
    );
    btnActivar?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(mfaSetup);
    expect(generarQr).toHaveBeenCalledWith(
      'otpauth://totp/Biblio-TK:staff?secret=JBSWY3DPEHPK3PXP',
      { width: 200, margin: 1 },
    );
    expect(raiz.textContent).toContain('JBSWY3DPEHPK3PXP');
    const qrImg = raiz.querySelector<HTMLImageElement>(
      'img[alt="Código QR para enrolamiento MFA voluntario"]',
    );
    expect(qrImg?.getAttribute('src')).toBe('data:image/png;base64,CARD_MOCK_QR');

    const input = raiz.querySelector<HTMLInputElement>('#mfa-card-activate-code')!;
    input.value = '123456';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const btnConfirmar = Array.from(raiz.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirmar y activar'),
    );
    btnConfirmar?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(mfaActivate, { body: { codigo: '123456' } });
    expect(invoke).toHaveBeenCalledWith(mfaEstado);
    for (const c of codigos) {
      expect(raiz.textContent).toContain(c);
    }
    expect(raiz.textContent).toContain('Habilitado');
    expect(stepUp.mfaHabilitado()).toBe(true);
  });

  it('muestra alerta cuando quedan <= 2 códigos y permite regenerar códigos de respaldo', async () => {
    const nuevosCodigos = Array.from({ length: 10 }, (_, idx) => `NEW${idx}-12345`);
    invoke
      .mockResolvedValueOnce({
        habilitado: true,
        obligatorio: true,
        aplicaARol: true,
        fechaActivacion: '2026-12-03T18:00:00.000Z',
        codigosRespaldoRestantes: 2,
      })
      .mockResolvedValueOnce({ codigosRespaldo: nuevosCodigos })
      .mockResolvedValueOnce({
        habilitado: true,
        obligatorio: true,
        aplicaARol: true,
        fechaActivacion: '2026-12-03T18:00:00.000Z',
        codigosRespaldoRestantes: 10,
      });

    TestBed.configureTestingModule({
      imports: [MfaSeguridadCardComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
      ],
    });

    const fixture = TestBed.createComponent(MfaSeguridadCardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const raiz = fixture.nativeElement as HTMLElement;
    expect(raiz.querySelector('[data-testid="mfa-alerta-pocos-codigos"]')).not.toBeNull();

    const btnRegenerar = Array.from(raiz.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Regenerar códigos de respaldo'),
    );
    btnRegenerar?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(mfaRegenerarCodigosRespaldo, {});
    for (const c of nuevosCodigos) {
      expect(raiz.textContent).toContain(c);
    }
    expect(raiz.querySelector('[data-testid="mfa-alerta-pocos-codigos"]')).toBeNull();
  });

  it('no muestra error ni toast cuando el usuario cancela el step-up al regenerar códigos', async () => {
    invoke
      .mockResolvedValueOnce({
        habilitado: true,
        obligatorio: true,
        aplicaARol: true,
        fechaActivacion: '2026-12-03T18:00:00.000Z',
        codigosRespaldoRestantes: 5,
      })
      .mockRejectedValueOnce(new MfaCanceladoError());

    TestBed.configureTestingModule({
      imports: [MfaSeguridadCardComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: MFA_QR_GENERATOR, useValue: generarQr },
      ],
    });

    const mensajes = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(mensajes, 'add');

    const fixture = TestBed.createComponent(MfaSeguridadCardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const raiz = fixture.nativeElement as HTMLElement;
    expect(raiz.querySelector('[data-testid="mfa-alerta-pocos-codigos"]')).toBeNull();

    const btnRegenerar = Array.from(raiz.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Regenerar códigos de respaldo'),
    );
    btnRegenerar?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(addSpy).not.toHaveBeenCalled();
    expect(raiz.querySelector('[role="alert"]')).toBeNull();
  });
});
