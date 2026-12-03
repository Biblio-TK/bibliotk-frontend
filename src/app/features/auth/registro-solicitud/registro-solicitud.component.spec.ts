import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { crearSolicitudUsuario } from '../../../core/api/fn/usuarios/crear-solicitud-usuario';
import { RecaptchaService, type OpcionesRecaptcha } from '../../../core/services/recaptcha.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { RegistroSolicitudComponent } from './registro-solicitud.component';

describe('RegistroSolicitudComponent (RF-01)', () => {
  let fixture: ComponentFixture<RegistroSolicitudComponent>;
  const invoke = vi.fn();
  const recaptcha = {
    cargar: vi.fn<() => Promise<void>>(),
    renderizar: vi.fn<(contenedor: HTMLElement, opciones: OpcionesRecaptcha) => number>(),
    reiniciar: vi.fn<(id: number) => void>(),
  };
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    invoke.mockReset();
    recaptcha.cargar.mockReset().mockResolvedValue(undefined);
    recaptcha.renderizar.mockReset().mockReturnValue(5);
    recaptcha.reiniciar.mockReset();

    await TestBed.configureTestingModule({
      imports: [RegistroSolicitudComponent],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { invoke } },
        { provide: RecaptchaService, useValue: recaptcha },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RegistroSolicitudComponent);
    fixture.detectChanges();
    await estabilizar();
  });

  async function estabilizar(): Promise<void> {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  async function marcarCaptcha(token = 'token-1'): Promise<void> {
    recaptcha.renderizar.mock.calls.at(-1)![1].alResolver(token);
    await estabilizar();
  }

  function llenarFormularioValido(): void {
    fixture.componentInstance['formulario'].setValue({
      matriculaOIdentificador: '20260999',
      nombre: 'Sofía',
      apellidos: 'Vargas Luna',
      email: 'sofia.vargas@bibliotk.utt.edu.mx',
      telefono: '8711234567',
      carreraOArea: 'Ingeniería en Software',
      direccion: 'Av. Universidad 123, Torreón',
      password: 'Password2026!',
      confirmPassword: 'Password2026!',
      aceptaPrivacidadYReglamento: true,
    });
  }

  it('bloquea el envío si falta aceptar el Aviso de Privacidad y Reglamento', async () => {
    llenarFormularioValido();
    fixture.componentInstance['formulario'].controls.aceptaPrivacidadYReglamento.setValue(false);

    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    expect(invoke).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Debes aceptar el Aviso de Privacidad');
  });

  it('envía POST /usuarios/solicitud y muestra confirmación en estado PENDIENTE', async () => {
    invoke.mockResolvedValue({
      id: 'usr-new-1',
      matriculaOIdentificador: '20260999',
      nombre: 'Sofía',
      apellidos: 'Vargas Luna',
      email: 'sofia.vargas@bibliotk.utt.edu.mx',
      estado: 'PENDIENTE',
      rol: 'LECTOR',
    });

    llenarFormularioValido();
    await marcarCaptcha('token-1');
    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(
      crearSolicitudUsuario,
      expect.objectContaining({
        body: expect.objectContaining({
          matriculaOIdentificador: '20260999',
          email: 'sofia.vargas@bibliotk.utt.edu.mx',
          aceptaTerminos: true,
          recaptchaToken: 'token-1',
        }),
      }),
    );

    const confirmacion = el().querySelector('[data-testid="confirmacion-solicitud"]');
    expect(confirmacion).not.toBeNull();
    expect(confirmacion?.textContent).toContain('PENDIENTE');
    expect(confirmacion?.textContent).toContain('Sofía Vargas Luna');
  });

  it('muestra error claro ante conflicto 409 (matrícula o correo duplicado)', async () => {
    invoke.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { message: 'El correo electrónico ya está registrado.' },
      }),
    );

    llenarFormularioValido();
    await marcarCaptcha();
    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    expect(recaptcha.reiniciar).toHaveBeenCalledWith(5);
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'El correo electrónico ya está registrado.',
    );
  });

  it('abre el modal legal con Aviso de Privacidad y Reglamento Interno', () => {
    fixture.componentInstance['abrirModalLegal']('PRIVACIDAD');
    fixture.detectChanges();
    expect(fixture.componentInstance['mostrarAvisoModal']()).toBe(true);
    expect(fixture.componentInstance['pestanaLegal']()).toBe('PRIVACIDAD');

    fixture.componentInstance['abrirModalLegal']('REGLAMENTO');
    fixture.detectChanges();
    expect(fixture.componentInstance['pestanaLegal']()).toBe('REGLAMENTO');
  });

  it('exige marcar el captcha: sin token no envía y recuerda marcar la casilla', async () => {
    llenarFormularioValido();
    await estabilizar();

    const boton = el().querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(boton.disabled).toBe(false);
    boton.click();
    await estabilizar();

    expect(invoke).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Marca la casilla «No soy un robot»');
  });

  it('envía una sola vez aunque se pulse dos veces mientras se procesa la fotografía', async () => {
    invoke.mockResolvedValue({
      id: 'usr-new-1',
      estado: 'PENDIENTE',
      nombre: 'Sofía',
      apellidos: 'Vargas Luna',
    });
    let terminarFoto: (valor: string | null) => void = () => undefined;
    const componente = fixture.componentInstance as unknown as {
      normalizarFotografiaUrl: () => Promise<string | null>;
      onSubmit: () => Promise<void>;
    };
    vi.spyOn(componente, 'normalizarFotografiaUrl').mockReturnValue(
      new Promise((resolve) => (terminarFoto = resolve)),
    );
    llenarFormularioValido();
    await marcarCaptcha();

    const primera = componente.onSubmit();
    const segunda = componente.onSubmit();
    terminarFoto(null);
    await Promise.all([primera, segunda]);

    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('dibuja la casilla en tema claro, como la tarjeta, aunque el sitio esté en Noche', async () => {
    const tema = TestBed.inject(ThemeService);
    tema.setTheme('dark');
    try {
      recaptcha.renderizar.mockClear();
      fixture = TestBed.createComponent(RegistroSolicitudComponent);
      await estabilizar();

      expect(recaptcha.renderizar.mock.calls[0][1].tema).toBe('light');
    } finally {
      tema.setTheme('light');
    }
  });
});
