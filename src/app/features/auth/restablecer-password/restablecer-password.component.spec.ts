import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { restablecerPassword } from '../../../core/api/fn/auth/restablecer-password';
import { RestablecerPasswordComponent } from './restablecer-password.component';

describe('RestablecerPasswordComponent', () => {
  const invoke = vi.fn();

  const escribirCampo = (raiz: HTMLElement, selector: string, valor: string): HTMLInputElement => {
    const input = raiz.querySelector(selector) as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
  };

  const montarConToken = async (
    token?: string,
  ): Promise<ComponentFixture<RestablecerPasswordComponent>> => {
    await TestBed.configureTestingModule({
      imports: [RestablecerPasswordComponent],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { invoke } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(token ? { token } : {}),
            },
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(RestablecerPasswordComponent);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    invoke.mockReset();
  });

  it('muestra un error claro y enlace para solicitar otro si falta el token en la URL', async () => {
    const fixture = await montarConToken();
    const raiz = fixture.nativeElement as HTMLElement;

    expect(raiz.querySelector('[data-testid="error-token-invalido"]')?.textContent).toContain(
      'incompleto',
    );
    expect(
      raiz.querySelector('[data-testid="link-solicitar-nuevo-enlace"]')?.getAttribute('href'),
    ).toBe('/recuperar-password');
    expect(raiz.querySelector('#nueva-password')).toBeNull();
    fixture.destroy();
  });

  it('valida contraseña robusta y confirmación, y alterna visibilidad en ambos campos', async () => {
    const fixture = await montarConToken('token-valido-123');
    const raiz = fixture.nativeElement as HTMLElement;

    const btnToggleNueva = raiz.querySelector(
      '[data-testid="btn-toggle-nueva-password"]',
    ) as HTMLButtonElement;
    const btnToggleConfirmar = raiz.querySelector(
      '[data-testid="btn-toggle-confirmar-password"]',
    ) as HTMLButtonElement;

    const inputNueva = escribirCampo(raiz, '#nueva-password', 'debil');
    const inputConfirmar = escribirCampo(raiz, '#confirmar-password', 'otra');

    expect(inputNueva.type).toBe('password');
    expect(inputConfirmar.type).toBe('password');
    btnToggleNueva.click();
    btnToggleConfirmar.click();
    fixture.detectChanges();
    expect(inputNueva.type).toBe('text');
    expect(inputConfirmar.type).toBe('text');

    (raiz.querySelector('[data-testid="btn-restablecer-password"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(invoke).not.toHaveBeenCalled();
    expect(raiz.querySelector('[data-error="nuevaPassword"]')?.textContent).toContain('requisitos');

    escribirCampo(raiz, '#nueva-password', 'ClaveSegura1!');
    escribirCampo(raiz, '#confirmar-password', 'ClaveDistinta1!');
    fixture.detectChanges();

    (raiz.querySelector('[data-testid="btn-restablecer-password"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(invoke).not.toHaveBeenCalled();
    expect(raiz.querySelector('[data-error="confirmarPassword"]')?.textContent).toContain(
      'no coinciden',
    );
    fixture.destroy();
  });

  it('muestra error y enlace a /recuperar-password si el backend reporta token inválido o vencido', async () => {
    const fixture = await montarConToken('token-expirado');
    const raiz = fixture.nativeElement as HTMLElement;

    invoke.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          statusCode: 400,
          message: 'El enlace de recuperación es inválido o ha expirado. Solicita uno nuevo.',
        },
      }),
    );

    escribirCampo(raiz, '#nueva-password', 'ClaveSegura1!');
    escribirCampo(raiz, '#confirmar-password', 'ClaveSegura1!');
    fixture.detectChanges();

    (raiz.querySelector('[data-testid="btn-restablecer-password"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(raiz.querySelector('[data-testid="error-token-invalido"]')?.textContent).toContain(
      'inválido o ha expirado',
    );
    expect(
      raiz.querySelector('[data-testid="link-solicitar-nuevo-enlace"]')?.getAttribute('href'),
    ).toBe('/recuperar-password');
    fixture.destroy();
  });

  it('restablece la contraseña y redirige a /login con aviso de éxito', async () => {
    const fixture = await montarConToken('token-ok-999');
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const raiz = fixture.nativeElement as HTMLElement;

    invoke.mockResolvedValueOnce({
      message: 'Tu contraseña ha sido restablecida correctamente.',
    });

    escribirCampo(raiz, '#nueva-password', 'ClaveSegura1!');
    escribirCampo(raiz, '#confirmar-password', 'ClaveSegura1!');
    fixture.detectChanges();

    (raiz.querySelector('[data-testid="btn-restablecer-password"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(invoke).toHaveBeenCalledWith(restablecerPassword, {
      body: {
        token: 'token-ok-999',
        nuevaPassword: 'ClaveSegura1!',
      },
    });
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: { passwordRestablecida: '1' },
      replaceUrl: true,
    });
    fixture.destroy();
  });
});
