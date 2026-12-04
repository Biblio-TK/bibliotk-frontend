import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Api } from '../api/api';
import { mfaStepUp } from '../api/fn/auth-mfa/mfa-step-up';
import { MfaCanceladoError, esCancelacionMfa } from '../services/api-error.util';
import { MfaStepUpService } from './mfa-step-up.service';

describe('MfaStepUpService', () => {
  const invoke = vi.fn();
  let service: MfaStepUpService;

  beforeEach(() => {
    invoke.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: Api, useValue: { invoke } }],
    });
    service = TestBed.inject(MfaStepUpService);
  });

  it('solicita prueba TOTP, invoca POST /auth/mfa/step-up y resuelve con mfaProof', async () => {
    invoke.mockResolvedValueOnce({ mfaProof: 'proof-totp-1', expiresIn: 300 });

    const promesa = service.solicitarPrueba('MULTA_CONDONAR', 'multa-1');
    expect(service.visible()).toBe(true);
    expect(service.solicitudActiva()).toEqual({
      accion: 'MULTA_CONDONAR',
      recursoId: 'multa-1',
      etiquetaAmigable: 'Condonar multa',
    });

    await service.confirmar({ codigo: '123456' });
    await expect(promesa).resolves.toBe('proof-totp-1');
    expect(invoke).toHaveBeenCalledWith(mfaStepUp, {
      body: {
        accion: 'MULTA_CONDONAR',
        recursoId: 'multa-1',
        codigo: '123456',
      },
    });
    expect(service.visible()).toBe(false);
  });

  it('soporta código de respaldo y errores 401/429 manteniendo el diálogo abierto para reintentar', async () => {
    invoke
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 401,
          error: { statusCode: 401, message: 'Código de verificación inválido.' },
        }),
      )
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 429,
          error: { statusCode: 429, message: 'Too Many Requests' },
        }),
      )
      .mockResolvedValueOnce({ mfaProof: 'proof-backup', expiresIn: 300 });

    const promesa = service.solicitarPrueba('EJEMPLAR_ESTADO', 'copy-9');

    await service.confirmar({ codigo: '000000' });
    expect(service.visible()).toBe(true);
    expect(service.error()).toBe('Código de verificación inválido.');

    await service.confirmar({ codigo: '111111' });
    expect(service.visible()).toBe(true);
    expect(service.error()).toContain('Demasiados intentos');

    await service.confirmar({ codigoRespaldo: 'ABCDE-12345' });
    await expect(promesa).resolves.toBe('proof-backup');
    expect(service.visible()).toBe(false);
  });

  it('activa estado bloqueado cuando el backend responde 403 MFA_LOCKED', async () => {
    invoke.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 403,
        error: {
          statusCode: 403,
          code: 'MFA_LOCKED',
          message: 'Verificación MFA bloqueada temporalmente.',
        },
      }),
    );

    const promesa = service.solicitarPrueba('USUARIO_DICTAMINAR', 'user-2');
    await service.confirmar({ codigo: '123456' });

    expect(service.bloqueado()).toBe(true);
    expect(service.error()).toBe('Verificación MFA bloqueada temporalmente.');

    service.cancelar();
    await expect(promesa).rejects.toBeInstanceOf(MfaCanceladoError);
  });

  it('rechaza con MfaCanceladoError al cancelar y procesa cola de solicitudes concurrentes', async () => {
    invoke.mockResolvedValueOnce({ mfaProof: 'proof-segundo', expiresIn: 300 });

    const primera = service.solicitarPrueba('LIBRO_BAJA', 'book-1');
    const segunda = service.solicitarPrueba('PERSONAL_CREAR');

    expect(service.solicitudActiva()?.accion).toBe('LIBRO_BAJA');
    service.cancelar();

    let errorCapturado: unknown;
    try {
      await primera;
    } catch (err: unknown) {
      errorCapturado = err;
    }
    expect(esCancelacionMfa(errorCapturado)).toBe(true);
    expect(esCancelacionMfa(new Error('envuelto', { cause: errorCapturado }))).toBe(true);

    expect(service.visible()).toBe(true);
    expect(service.solicitudActiva()?.accion).toBe('PERSONAL_CREAR');

    await service.confirmar({ codigo: '654321' });
    await expect(segunda).resolves.toBe('proof-segundo');
    expect(service.visible()).toBe(false);
  });
});
