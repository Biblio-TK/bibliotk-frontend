import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { crearSolicitudUsuario } from '../../../core/api/fn/usuarios/crear-solicitud-usuario';
import { subirFotografiaSolicitud } from '../../../core/api/fn/usuarios/subir-fotografia-solicitud';
import { CapturaFotoComponent } from '../../../shared/components/captura-foto/captura-foto.component';
import { RecaptchaService, type OpcionesRecaptcha } from '../../../core/services/recaptcha.service';
import { environment } from '../../../../environments/environment';
import { RegistroComponent } from './registro.component';

describe('RegistroComponent', () => {
  const invoke = vi.fn();
  const recaptcha = {
    cargar: vi.fn<() => Promise<void>>(),
    renderizar: vi.fn<(contenedor: HTMLElement, opciones: OpcionesRecaptcha) => number>(),
    reiniciar: vi.fn<(id: number) => void>(),
  };
  let fixture: ComponentFixture<RegistroComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const escribir = (id: string, valor: string): void => {
    const campo = el().querySelector<HTMLInputElement>(`#${id}`);
    if (!campo) {
      throw new Error(`No existe el campo ${id}`);
    }
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const enviar = async (): Promise<void> => {
    el().querySelector('form')?.dispatchEvent(new Event('submit'));
    await estabilizar();
  };
  const opciones = (): OpcionesRecaptcha => recaptcha.renderizar.mock.calls.at(-1)![1];
  const marcarCaptcha = async (token = 'token-1'): Promise<void> => {
    opciones().alResolver(token);
    await estabilizar();
  };
  const botonEnviar = (): HTMLButtonElement =>
    el().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const aceptarAviso = (): void => {
    const casilla = el().querySelector<HTMLInputElement>('#acepta-terminos');
    if (!casilla) {
      throw new Error('No existe la casilla del aviso de privacidad');
    }
    casilla.click();
  };
  const llenarObligatorios = (): void => {
    escribir('nombre', ' Claudia ');
    escribir('apellidos', 'Méndez Ruiz');
    escribir('matricula', '20269001');
    escribir('email', 'claudia@ejemplo.test');
    escribir('password', 'ClaveSegura1!');
    escribir('confirmacion', 'ClaveSegura1!');
    aceptarAviso();
  };

  beforeEach(async () => {
    invoke.mockReset();
    invoke.mockResolvedValue({ id: 'nuevo', estado: 'PENDIENTE' });
    recaptcha.cargar.mockReset().mockResolvedValue(undefined);
    recaptcha.renderizar.mockReset().mockReturnValue(3);
    recaptcha.reiniciar.mockReset();
    TestBed.configureTestingModule({
      imports: [RegistroComponent],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { invoke } },
        { provide: RecaptchaService, useValue: recaptcha },
      ],
    });
    fixture = TestBed.createComponent(RegistroComponent);
    await estabilizar();
  });

  it('envía la solicitud con los datos recortados y sin opcionales vacíos', async () => {
    llenarObligatorios();
    await marcarCaptcha('token-1');
    await enviar();

    expect(invoke).toHaveBeenCalledWith(crearSolicitudUsuario, {
      body: {
        nombre: 'Claudia',
        apellidos: 'Méndez Ruiz',
        matriculaOIdentificador: '20269001',
        email: 'claudia@ejemplo.test',
        password: 'ClaveSegura1!',
        aceptaTerminos: true,
        recaptchaToken: 'token-1',
      },
    });
    expect(el().textContent).toContain('Solicitud enviada');
    expect(el().textContent).toContain('cuando biblioteca la apruebe');
  });

  it('incluye los opcionales cuando se llenan', async () => {
    llenarObligatorios();
    escribir('carrera', 'Ingeniería en Software');
    escribir('telefono', '8711234567');
    escribir('foto', 'https://ejemplo.test/foto.jpg');
    await marcarCaptcha();
    await enviar();

    expect(invoke).toHaveBeenCalledWith(
      crearSolicitudUsuario,
      expect.objectContaining({
        body: expect.objectContaining({
          carreraOArea: 'Ingeniería en Software',
          telefono: '8711234567',
          fotografiaUrl: 'https://ejemplo.test/foto.jpg',
        }),
      }),
    );
  });

  it('no envía si las contraseñas no coinciden o son cortas', async () => {
    llenarObligatorios();
    await marcarCaptcha();
    escribir('confirmacion', 'OtraClave1!');
    await enviar();
    expect(el().textContent).toContain('Las contraseñas no coinciden');

    escribir('password', 'corta');
    escribir('confirmacion', 'corta');
    await enviar();
    expect(el().querySelector('[data-error="password"]')?.textContent).toContain(
      'no cumple todos los requisitos',
    );
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each([
    ['sin carácter especial', 'ClaveSegura1'],
    ['sin mayúscula', 'clavesegura1!'],
    ['sin minúscula', 'CLAVESEGURA1!'],
    ['sin número', 'ClaveSegura!'],
    ['de 7 caracteres', 'Clave1!'],
  ])('rechaza una contraseña %s', async (_caso, clave) => {
    llenarObligatorios();
    await marcarCaptcha();
    escribir('password', clave);
    escribir('confirmacion', clave);
    await enviar();

    expect(el().querySelector('[data-error="password"]')).not.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('marca en vivo los requisitos de la contraseña que ya se cumplen', async () => {
    escribir('password', 'clave1');
    await estabilizar();
    const cumple = (id: string): string | null | undefined =>
      el().querySelector(`[data-requisito="${id}"]`)?.getAttribute('data-cumple');

    expect(cumple('minuscula')).toBe('true');
    expect(cumple('numero')).toBe('true');
    expect(cumple('mayuscula')).toBe('false');
    expect(cumple('especial')).toBe('false');
    expect(cumple('longitud')).toBe('false');
  });

  it('muestra el conflicto del backend y conserva lo escrito', async () => {
    invoke.mockRejectedValueOnce({
      status: 409,
      error: { message: 'Ya existe una cuenta o solicitud con la matrícula 20269001.' },
    });
    llenarObligatorios();
    await marcarCaptcha();
    await enviar();

    expect(el().textContent).toContain(
      'Ya existe una cuenta o solicitud con la matrícula 20269001.',
    );
    expect(el().querySelector<HTMLInputElement>('#nombre')?.value).toBe(' Claudia ');
    expect(el().textContent).not.toContain('Solicitud enviada');
  });

  it('enlaza de vuelta al inicio de sesión', () => {
    expect(el().querySelector('a[href="/login"]')).not.toBeNull();
  });

  describe('verificación anti-bot (reCAPTCHA)', () => {
    it('dibuja el widget con la clave del entorno', () => {
      expect(recaptcha.cargar).toHaveBeenCalled();
      const [contenedor, parametros] = recaptcha.renderizar.mock.calls[0];
      expect(contenedor.closest('app-recaptcha')).not.toBeNull();
      expect(parametros.siteKey).toBe(environment.recaptchaSiteKey);
    });

    it('sin marcar el captcha no envía, pero el botón explica qué falta y muestra los errores', async () => {
      escribir('nombre', 'Claudia');
      await estabilizar();

      expect(botonEnviar().disabled).toBe(false);
      botonEnviar().click();
      await estabilizar();

      expect(invoke).not.toHaveBeenCalled();
      expect(el().textContent).toContain('Marca la casilla «No soy un robot»');
      expect(el().querySelector('#apellidos')?.getAttribute('class')).toContain('ng-invalid');
      expect(el().querySelector('[aria-live="polite"]')?.textContent).toContain('No soy un robot');
    });

    it('si el captcha caduca borra el token y avisa', async () => {
      llenarObligatorios();
      await marcarCaptcha();
      opciones().alCaducar();
      await estabilizar();

      await enviar();
      expect(invoke).not.toHaveBeenCalled();
      expect(el().textContent).toContain('La verificación caducó. Márcala de nuevo.');
    });

    it('si el envío falla muestra el motivo, reinicia el widget y pide marcarlo otra vez', async () => {
      invoke.mockRejectedValueOnce({
        status: 403,
        error: { message: 'La verificación anti-bot (reCAPTCHA) ha expirado o ya fue utilizada.' },
      });
      llenarObligatorios();
      await marcarCaptcha();
      await enviar();

      expect(el().textContent).toContain('ha expirado o ya fue utilizada');
      expect(recaptcha.reiniciar).toHaveBeenCalledWith(3);
      invoke.mockClear();
      await enviar();
      expect(invoke).not.toHaveBeenCalled();
    });

    it('envía una sola vez aunque se pulse dos veces', async () => {
      let responder: (valor: unknown) => void = () => undefined;
      invoke.mockReturnValueOnce(new Promise((resolve) => (responder = resolve)));
      llenarObligatorios();
      await marcarCaptcha();
      el().querySelector('form')?.dispatchEvent(new Event('submit'));
      el().querySelector('form')?.dispatchEvent(new Event('submit'));
      responder({ id: 'nuevo', estado: 'PENDIENTE' });
      await estabilizar();

      expect(invoke).toHaveBeenCalledTimes(1);
    });

    it('si el script de Google no carga lo avisa y permite reintentar', async () => {
      TestBed.resetTestingModule();
      recaptcha.cargar.mockReset().mockRejectedValueOnce(new Error('sin red'));
      recaptcha.renderizar.mockReset().mockReturnValue(3);
      TestBed.configureTestingModule({
        imports: [RegistroComponent],
        providers: [
          provideRouter([]),
          { provide: Api, useValue: { invoke } },
          { provide: RecaptchaService, useValue: recaptcha },
        ],
      });
      fixture = TestBed.createComponent(RegistroComponent);
      await estabilizar();

      expect(el().textContent).toContain('No se pudo cargar la verificación anti-bot.');
      expect(recaptcha.renderizar).not.toHaveBeenCalled();

      recaptcha.cargar.mockResolvedValueOnce(undefined);
      el().querySelector<HTMLButtonElement>('[data-reintentar-captcha]')!.click();
      await estabilizar();

      expect(recaptcha.renderizar).toHaveBeenCalledTimes(1);
      expect(el().textContent).not.toContain('No se pudo cargar la verificación anti-bot.');
    });

    it('si se destruye antes de que cargue el script no dibuja el widget', async () => {
      TestBed.resetTestingModule();
      let terminarCarga: () => void = () => undefined;
      recaptcha.cargar
        .mockReset()
        .mockReturnValueOnce(new Promise<void>((r) => (terminarCarga = r)));
      recaptcha.renderizar.mockReset();
      TestBed.configureTestingModule({
        imports: [RegistroComponent],
        providers: [
          provideRouter([]),
          { provide: Api, useValue: { invoke } },
          { provide: RecaptchaService, useValue: recaptcha },
        ],
      });
      fixture = TestBed.createComponent(RegistroComponent);
      fixture.detectChanges();
      expect(recaptcha.cargar).toHaveBeenCalled();
      fixture.destroy();
      terminarCarga();
      await new Promise((resolve) => setTimeout(resolve));

      expect(recaptcha.renderizar).not.toHaveBeenCalled();
    });
  });

  describe('sin clave pública configurada', () => {
    const claveOriginal = environment.recaptchaSiteKey;
    afterEach(() => {
      environment.recaptchaSiteKey = claveOriginal;
      delete (
        globalThis as typeof globalThis & {
          __BIBLIOTK_ENV__?: { recaptchaSiteKey?: string };
        }
      ).__BIBLIOTK_ENV__;
    });

    it('avisa que la verificación no está disponible, sin cargar Google ni ofrecer reintento', async () => {
      environment.recaptchaSiteKey = '';
      TestBed.resetTestingModule();
      recaptcha.cargar.mockReset().mockResolvedValue(undefined);
      recaptcha.renderizar.mockReset();
      TestBed.configureTestingModule({
        imports: [RegistroComponent],
        providers: [
          provideRouter([]),
          { provide: Api, useValue: { invoke } },
          { provide: RecaptchaService, useValue: recaptcha },
        ],
      });
      fixture = TestBed.createComponent(RegistroComponent);
      await estabilizar();

      expect(recaptcha.cargar).not.toHaveBeenCalled();
      expect(el().textContent).toContain('La verificación anti-bot no está disponible');
      expect(el().querySelector('[data-reintentar-captcha]')).toBeNull();
    });

    it('prioriza recaptchaSiteKey inyectada en runtime cuando environment.recaptchaSiteKey está vacía', async () => {
      environment.recaptchaSiteKey = '';
      (
        globalThis as typeof globalThis & {
          __BIBLIOTK_ENV__?: { recaptchaSiteKey?: string };
        }
      ).__BIBLIOTK_ENV__ = { recaptchaSiteKey: 'clave-runtime-vps' };
      TestBed.resetTestingModule();
      recaptcha.cargar.mockReset().mockResolvedValue(undefined);
      recaptcha.renderizar.mockReset().mockReturnValue(7);
      TestBed.configureTestingModule({
        imports: [RegistroComponent],
        providers: [
          provideRouter([]),
          { provide: Api, useValue: { invoke } },
          { provide: RecaptchaService, useValue: recaptcha },
        ],
      });
      fixture = TestBed.createComponent(RegistroComponent);
      await estabilizar();

      expect(recaptcha.cargar).toHaveBeenCalled();
      const [, parametros] = recaptcha.renderizar.mock.calls[0];
      expect(parametros.siteKey).toBe('clave-runtime-vps');
    });
  });

  describe('aviso de privacidad', () => {
    it('no envía si no se acepta el aviso y lo indica junto a la casilla', async () => {
      llenarObligatorios();
      aceptarAviso();
      await marcarCaptcha();
      await enviar();

      expect(invoke).not.toHaveBeenCalled();
      expect(el().textContent).toContain('Debes aceptar el Aviso de Privacidad');
    });

    it('abre el Aviso de Privacidad y el Reglamento desde el enlace', async () => {
      el().querySelector<HTMLButtonElement>('[data-abrir-aviso="PRIVACIDAD"]')!.click();
      await estabilizar();
      expect(document.body.textContent).toContain('Aviso de Privacidad y Protección de Datos');

      el().querySelector<HTMLButtonElement>('[data-abrir-aviso="REGLAMENTO"]')!.click();
      await estabilizar();
      expect(document.body.textContent).toContain('Reglamento Interno de Préstamo Bibliotecario');
    });
  });

  describe('fotografía con cámara', () => {
    const foto = new File(['jpeg'], 'foto-1.jpg', { type: 'image/jpeg' });
    const abrirYCapturar = async (): Promise<void> => {
      el().querySelector<HTMLButtonElement>('[data-testid="registro-tomar-foto"]')!.click();
      await estabilizar();
      const captura = fixture.debugElement.query(By.directive(CapturaFotoComponent));
      expect(captura).not.toBeNull();
      (captura.componentInstance as CapturaFotoComponent).capturada.emit(foto);
      await estabilizar();
    };

    it('sube la captura y envía la URL devuelta en la solicitud', async () => {
      invoke.mockImplementation((fn: unknown) =>
        Promise.resolve(
          fn === subirFotografiaSolicitud
            ? { url: '/uploads/usuarios/abc.jpg', key: 'k', mimeType: 'image/jpeg', size: 4 }
            : { id: 'nuevo', estado: 'PENDIENTE' },
        ),
      );
      llenarObligatorios();

      await abrirYCapturar();

      expect(invoke).toHaveBeenCalledWith(subirFotografiaSolicitud, { body: { foto } });
      expect(fixture.debugElement.query(By.directive(CapturaFotoComponent))).toBeNull();
      expect(el().querySelector<HTMLInputElement>('#foto')!.value).toBe(
        '/uploads/usuarios/abc.jpg',
      );
      expect(
        el()
          .querySelector<HTMLImageElement>('[data-testid="registro-foto-previa"]')!
          .getAttribute('src'),
      ).toBe(`${environment.apiUrl}/uploads/usuarios/abc.jpg`);

      await marcarCaptcha();
      await enviar();

      expect(invoke).toHaveBeenCalledWith(
        crearSolicitudUsuario,
        expect.objectContaining({
          body: expect.objectContaining({ fotografiaUrl: '/uploads/usuarios/abc.jpg' }),
        }),
      );
    });

    it('si la subida falla lo explica y no asigna la fotografía', async () => {
      invoke.mockRejectedValueOnce(new Error('falló'));

      await abrirYCapturar();

      expect(el().querySelector('[data-testid="registro-foto-error"]')?.textContent).toContain(
        'No fue posible subir tu fotografía',
      );
      expect(el().querySelector<HTMLInputElement>('#foto')!.value).toBe('');
    });

    it('cancelar la cámara cierra el modal sin subir nada', async () => {
      el().querySelector<HTMLButtonElement>('[data-testid="registro-tomar-foto"]')!.click();
      await estabilizar();
      const captura = fixture.debugElement.query(By.directive(CapturaFotoComponent));
      (captura.componentInstance as CapturaFotoComponent).cerrada.emit();
      await estabilizar();

      expect(fixture.debugElement.query(By.directive(CapturaFotoComponent))).toBeNull();
      expect(invoke).not.toHaveBeenCalled();
    });
  });
});
