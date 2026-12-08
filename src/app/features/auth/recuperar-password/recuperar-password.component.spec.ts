import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { solicitarRecuperacionPassword } from '../../../core/api/fn/auth/solicitar-recuperacion-password';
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
});
