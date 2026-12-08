import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { obtenerPreguntaRecuperacion } from '../../../core/api/fn/auth/obtener-pregunta-recuperacion';
import { solicitarRecuperacionPassword } from '../../../core/api/fn/auth/solicitar-recuperacion-password';
import { verificarPreguntaRecuperacion } from '../../../core/api/fn/auth/verificar-pregunta-recuperacion';
import {
  MENSAJE_GENERICO_RECUPERACION,
  RecuperarPasswordComponent,
} from './recuperar-password.component';

describe('RecuperarPasswordComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<RecuperarPasswordComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const escribirEmail = (valor: string): void => {
    const input = el().querySelector('#recovery-email') as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const escribirCampo = (selector: string, valor: string): void => {
    const input = el().querySelector(selector) as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  beforeEach(async () => {
    invoke.mockReset();
    await TestBed.configureTestingModule({
      imports: [RecuperarPasswordComponent],
      providers: [provideRouter([]), { provide: Api, useValue: { invoke } }],
    }).compileComponents();

    fixture = TestBed.createComponent(RecuperarPasswordComponent);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('valida correo obligatorio y formato inválido sin llamar al API', () => {
    const btn = el().querySelector(
      '[data-testid="btn-solicitar-recuperacion"]',
    ) as HTMLButtonElement;
    btn.click();
    fixture.detectChanges();

    expect(invoke).not.toHaveBeenCalled();
    expect(el().querySelector('[data-error="email"]')?.textContent).toContain('Ingresa tu correo');

    escribirEmail('no-es-un-correo');
    btn.click();
    fixture.detectChanges();

    expect(invoke).not.toHaveBeenCalled();
    expect(el().querySelector('[data-error="email"]')?.textContent).toContain(
      'correo electrónico válido',
    );
  });

  it('deshabilita el botón durante el envío y muestra siempre el mensaje genérico al confirmar', async () => {
    let resolverPromesa!: (valor: { message: string }) => void;
    invoke.mockImplementation(
      () =>
        new Promise<{ message: string }>((resolve) => {
          resolverPromesa = resolve;
        }),
    );

    escribirEmail('  lector@bibliotk.utt.edu.mx  ');
    fixture.detectChanges();

    const btn = el().querySelector(
      '[data-testid="btn-solicitar-recuperacion"]',
    ) as HTMLButtonElement;
    btn.click();
    fixture.detectChanges();

    expect(btn.disabled).toBe(true);
    expect(invoke).toHaveBeenCalledWith(solicitarRecuperacionPassword, {
      body: { email: 'lector@bibliotk.utt.edu.mx' },
    });

    resolverPromesa({ message: 'Respuesta del backend' });
    await fixture.whenStable();
    fixture.detectChanges();

    const confirmacion = el().querySelector('[data-testid="mensaje-generico-recuperacion"]');
    expect(confirmacion?.textContent).toContain(MENSAJE_GENERICO_RECUPERACION);
  });

  it('maneja el error 429 mostrando un aviso claro y habilita nuevamente el envío', async () => {
    invoke.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 429,
        error: { statusCode: 429, message: 'Too Many Requests' },
      }),
    );

    escribirEmail('lector@bibliotk.utt.edu.mx');
    fixture.detectChanges();

    const btn = el().querySelector(
      '[data-testid="btn-solicitar-recuperacion"]',
    ) as HTMLButtonElement;
    btn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="error-recuperar-password"]')?.textContent).toContain(
      'demasiadas solicitudes',
    );
    expect(btn.disabled).toBe(false);
    expect(el().querySelector('[data-testid="mensaje-generico-recuperacion"]')).toBeNull();
  });

  it('permite cambiar a pregunta secreta, consultar la pregunta y navegar con token al acertar', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    invoke
      .mockResolvedValueOnce({ pregunta: '¿Cómo se llamaba tu primera mascota?' })
      .mockResolvedValueOnce({ token: 'tok-recuperacion-123', expiresIn: 600 });

    el().querySelector<HTMLButtonElement>('[data-testid="tab-metodo-pregunta"]')?.click();
    fixture.detectChanges();

    escribirCampo('#recovery-identifier', '  20260001  ');
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('[data-testid="btn-consultar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(obtenerPreguntaRecuperacion, {
      body: { identifier: '20260001' },
    });
    expect(el().querySelector('[data-testid="pregunta-secreta-mostrada"]')?.textContent).toContain(
      '¿Cómo se llamaba tu primera mascota?',
    );

    escribirCampo('#recovery-answer', 'Firulais');
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('[data-testid="btn-verificar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(verificarPreguntaRecuperacion, {
      body: { identifier: '20260001', respuesta: 'Firulais' },
    });
    expect(navigate).toHaveBeenCalledWith(['/restablecer-password'], {
      queryParams: { token: 'tok-recuperacion-123' },
    });
  });

  it('solicita código TOTP o de respaldo cuando el personal tiene MFA habilitado', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    invoke
      .mockResolvedValueOnce({ pregunta: '¿Cuál fue el primer libro que leíste por gusto?' })
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 403,
          error: {
            statusCode: 403,
            code: 'MFA_REQUIRED',
            message: 'Tu cuenta tiene verificación en dos pasos.',
          },
        }),
      )
      .mockResolvedValueOnce({ token: 'tok-staff-mfa', expiresIn: 600 });

    el().querySelector<HTMLButtonElement>('[data-testid="tab-metodo-pregunta"]')?.click();
    fixture.detectChanges();

    escribirCampo('#recovery-identifier', 'admin@bibliotk.utt.edu.mx');
    el().querySelector<HTMLButtonElement>('[data-testid="btn-consultar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    escribirCampo('#recovery-answer', 'El Principito');
    el().querySelector<HTMLButtonElement>('[data-testid="btn-verificar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="bloque-mfa-recuperacion"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="error-recuperar-password"]')?.textContent).toContain(
      'verificación en dos pasos',
    );

    // Cambia a código de respaldo y verifica
    el().querySelector<HTMLButtonElement>('[data-testid="btn-alternar-mfa-recuperacion"]')?.click();
    fixture.detectChanges();
    escribirCampo('#recovery-mfa-backup', 'ABCDE-12345');
    el().querySelector<HTMLButtonElement>('[data-testid="btn-verificar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenLastCalledWith(verificarPreguntaRecuperacion, {
      body: {
        identifier: 'admin@bibliotk.utt.edu.mx',
        respuesta: 'El Principito',
        codigoRespaldo: 'ABCDE-12345',
      },
    });
    expect(navigate).toHaveBeenCalledWith(['/restablecer-password'], {
      queryParams: { token: 'tok-staff-mfa' },
    });
  });

  it('muestra aviso de bloqueo temporal tras 5 respuestas incorrectas y ofrece cambiar a correo', async () => {
    invoke.mockResolvedValueOnce({ pregunta: '¿Cómo se llamaba tu primera mascota?' });
    for (let i = 0; i < 5; i += 1) {
      invoke.mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 400,
          error: { statusCode: 400, message: 'No fue posible verificar la respuesta.' },
        }),
      );
    }

    el().querySelector<HTMLButtonElement>('[data-testid="tab-metodo-pregunta"]')?.click();
    fixture.detectChanges();
    escribirCampo('#recovery-identifier', '20260001');
    el().querySelector<HTMLButtonElement>('[data-testid="btn-consultar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    for (let intento = 1; intento <= 5; intento += 1) {
      escribirCampo('#recovery-answer', `incorrecta-${intento}`);
      el().querySelector<HTMLButtonElement>('[data-testid="btn-verificar-pregunta"]')?.click();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    const bloqueo = el().querySelector('[data-testid="aviso-bloqueo-pregunta"]');
    expect(bloqueo?.textContent).toContain('5 respuestas incorrectas');
    expect(
      el().querySelector<HTMLButtonElement>('[data-testid="btn-verificar-pregunta"]')?.disabled,
    ).toBe(true);

    el().querySelector<HTMLButtonElement>('[data-testid="btn-cambiar-a-correo"]')?.click();
    fixture.detectChanges();
    expect(el().querySelector('#recovery-email')).not.toBeNull();
  });

  it('muestra bloqueo temporal inmediato cuando el servidor responde 423 o 429', async () => {
    invoke
      .mockResolvedValueOnce({ pregunta: '¿Cómo se llamaba tu primera mascota?' })
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 423,
          error: { statusCode: 423, message: 'Método bloqueado temporalmente por 30 minutos.' },
        }),
      );

    el().querySelector<HTMLButtonElement>('[data-testid="tab-metodo-pregunta"]')?.click();
    fixture.detectChanges();
    escribirCampo('#recovery-identifier', '20260001');
    el().querySelector<HTMLButtonElement>('[data-testid="btn-consultar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    escribirCampo('#recovery-answer', 'cualquiera');
    el().querySelector<HTMLButtonElement>('[data-testid="btn-verificar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="aviso-bloqueo-pregunta"]')?.textContent).toContain(
      'bloqueado temporalmente',
    );
  });
});
