import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { configurarPreguntaSeguridad } from '../../../../core/api/fn/auth/configurar-pregunta-seguridad';
import { obtenerPreguntaSeguridad } from '../../../../core/api/fn/auth/obtener-pregunta-seguridad';
import type { PreguntaSeguridadEstadoDto } from '../../../../core/api/models/pregunta-seguridad-estado-dto';
import { MfaCanceladoError } from '../../../../core/services/api-error.util';
import { PreguntaSeguridadCardComponent } from './pregunta-seguridad-card.component';

const CATALOGO_MOCK = [
  '¿Cómo se llamaba tu primera mascota?',
  '¿Cuál fue el primer libro que leíste por gusto?',
];

function crearEstado(
  parcial: Partial<PreguntaSeguridadEstadoDto> = {},
): PreguntaSeguridadEstadoDto {
  return {
    configurada: false,
    pregunta: null,
    catalogo: [...CATALOGO_MOCK],
    ...parcial,
  };
}

function escribir(el: HTMLElement, selector: string, valor: string): void {
  const control = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
  control.value = valor;
  control.dispatchEvent(
    new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
  );
}

describe('PreguntaSeguridadCardComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<PreguntaSeguridadCardComponent>;

  const raiz = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function montar(): Promise<void> {
    fixture = TestBed.createComponent(PreguntaSeguridadCardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    invoke.mockReset();
    TestBed.configureTestingModule({
      imports: [PreguntaSeguridadCardComponent],
      providers: [MessageService, { provide: Api, useValue: { invoke } }],
    });
  });

  afterEach(() => {
    fixture?.destroy();
  });

  it('valida formulario reactivo y guarda la pregunta secreta sin volver a mostrar la respuesta', async () => {
    invoke
      .mockResolvedValueOnce(crearEstado({ configurada: false, pregunta: null }))
      .mockResolvedValueOnce(
        crearEstado({
          configurada: true,
          pregunta: CATALOGO_MOCK[1],
        }),
      );

    await montar();

    expect(invoke).toHaveBeenCalledWith(obtenerPreguntaSeguridad);
    expect(raiz().querySelector('[data-testid="badge-estado-pregunta"]')?.textContent).toContain(
      'Sin configurar',
    );

    // Intento vacío -> validaciones reactivas sin llamar al API
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-guardar-pregunta"]')?.click();
    fixture.detectChanges();
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(raiz().querySelector('[data-error="respuesta"]')).not.toBeNull();
    expect(raiz().querySelector('[data-error="passwordActual"]')).not.toBeNull();

    // Respuestas distintas -> error de coincidencia
    escribir(raiz(), '#pregunta-seguridad-select', CATALOGO_MOCK[1]);
    escribir(raiz(), '#pregunta-respuesta-input', 'Rayuela');
    escribir(raiz(), '#pregunta-confirmar-input', 'Pedro Páramo');
    escribir(raiz(), '#pregunta-password-actual', 'LectorBiblio2026!');
    fixture.detectChanges();
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-guardar-pregunta"]')?.click();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(raiz().querySelector('[data-error="confirmarRespuesta"]')?.textContent).toContain(
      'no coinciden',
    );

    // Datos válidos -> llama PUT /auth/pregunta-seguridad
    escribir(raiz(), '#pregunta-confirmar-input', 'Rayuela');
    fixture.detectChanges();
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-guardar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(configurarPreguntaSeguridad, {
      body: {
        pregunta: CATALOGO_MOCK[1],
        respuesta: 'Rayuela',
        passwordActual: 'LectorBiblio2026!',
      },
    });
    expect(raiz().querySelector('[data-testid="badge-estado-pregunta"]')?.textContent).toContain(
      'Configurada',
    );
    const resumen = raiz().querySelector('[data-testid="pregunta-configurada-resumen"]');
    expect(resumen?.textContent).toContain(CATALOGO_MOCK[1]);
    expect(resumen?.textContent).not.toContain('Rayuela');
  });

  it('muestra la pregunta configurada y permite editarla, manejando contraseña incorrecta y cancelación MFA', async () => {
    invoke
      .mockResolvedValueOnce(crearEstado({ configurada: true, pregunta: CATALOGO_MOCK[0] }))
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 400,
          error: { statusCode: 400, message: 'La contraseña actual es incorrecta.' },
        }),
      )
      .mockRejectedValueOnce(new MfaCanceladoError());

    await montar();

    expect(
      raiz().querySelector('[data-testid="pregunta-configurada-resumen"]')?.textContent,
    ).toContain(CATALOGO_MOCK[0]);

    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-editar-pregunta"]')?.click();
    fixture.detectChanges();

    escribir(raiz(), '#pregunta-respuesta-input', 'Firulais');
    escribir(raiz(), '#pregunta-confirmar-input', 'Firulais');
    escribir(raiz(), '#pregunta-password-actual', 'Incorrecta1!');
    fixture.detectChanges();
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-guardar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(raiz().querySelector('[data-testid="pregunta-error-accion"]')?.textContent).toContain(
      'La contraseña actual es incorrecta.',
    );

    // Si personal cancela MFA step-up no muestra banner de error
    raiz().querySelector<HTMLButtonElement>('[data-testid="btn-guardar-pregunta"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(raiz().querySelector('[data-testid="pregunta-error-accion"]')).toBeNull();
  });

  it('muestra error de carga y permite reintentar', async () => {
    invoke
      .mockRejectedValueOnce({ error: { message: 'Servicio no disponible.' } })
      .mockResolvedValueOnce(crearEstado({ configurada: true, pregunta: CATALOGO_MOCK[0] }));

    await montar();

    const alerta = raiz().querySelector('[data-testid="pregunta-error-carga"]');
    expect(alerta?.textContent).toContain('Servicio no disponible.');

    alerta?.querySelector<HTMLButtonElement>('button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(
      raiz().querySelector('[data-testid="pregunta-configurada-resumen"]')?.textContent,
    ).toContain(CATALOGO_MOCK[0]);
  });
});
