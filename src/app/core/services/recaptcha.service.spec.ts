import { TestBed } from '@angular/core/testing';
import { RecaptchaService } from './recaptcha.service';

type VentanaRecaptcha = Window & {
  grecaptcha?: { render: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> };
  bibliotkRecaptchaListo?: () => void;
};

describe('RecaptchaService', () => {
  const ventana = window as VentanaRecaptcha;
  let service: RecaptchaService;

  const scripts = (): HTMLScriptElement[] =>
    [...document.querySelectorAll<HTMLScriptElement>('script')].filter((s) =>
      s.src.includes('recaptcha/api.js'),
    );

  beforeEach(() => {
    scripts().forEach((s) => s.remove());
    delete ventana.grecaptcha;
    delete ventana.bibliotkRecaptchaListo;
    TestBed.configureTestingModule({});
    service = TestBed.inject(RecaptchaService);
  });

  afterEach(() => scripts().forEach((s) => s.remove()));

  it('inserta un solo script explícito y resuelve cuando Google avisa que está listo', async () => {
    const primera = service.cargar();
    const segunda = service.cargar();

    expect(scripts()).toHaveLength(1);
    const url = new URL(scripts()[0].src);
    expect(url.origin + url.pathname).toBe('https://www.google.com/recaptcha/api.js');
    expect(url.searchParams.get('render')).toBe('explicit');
    expect(url.searchParams.get('onload')).toBe('bibliotkRecaptchaListo');

    ventana.bibliotkRecaptchaListo?.();
    await expect(primera).resolves.toBeUndefined();
    await expect(segunda).resolves.toBeUndefined();
  });

  it('si el script falla rechaza y el reintento vuelve a insertarlo', async () => {
    const intento = service.cargar();
    scripts()[0].dispatchEvent(new Event('error'));

    await expect(intento).rejects.toBeTruthy();
    expect(scripts()).toHaveLength(0);

    void service.cargar();
    expect(scripts()).toHaveLength(1);
  });

  it('renderiza con la clave, el tema y los tres callbacks, y reinicia por id', () => {
    const render = vi.fn().mockReturnValue(7);
    const reset = vi.fn();
    ventana.grecaptcha = { render, reset };
    const contenedor = document.createElement('div');
    const alResolver = vi.fn();
    const alCaducar = vi.fn();
    const alFallar = vi.fn();

    const id = service.renderizar(contenedor, {
      siteKey: 'clave',
      tema: 'dark',
      alResolver,
      alCaducar,
      alFallar,
    });

    expect(id).toBe(7);
    const [destino, parametros] = render.mock.calls[0];
    expect(destino).toBe(contenedor);
    expect(parametros).toEqual(expect.objectContaining({ sitekey: 'clave', theme: 'dark' }));
    parametros.callback('tok');
    parametros['expired-callback']();
    parametros['error-callback']();
    expect(alResolver).toHaveBeenCalledWith('tok');
    expect(alCaducar).toHaveBeenCalled();
    expect(alFallar).toHaveBeenCalled();

    service.reiniciar(7);
    expect(reset).toHaveBeenCalledWith(7);
  });

  it('si Google nunca avisa que está listo, rechaza a los 15 s y permite reintentar', async () => {
    vi.useFakeTimers();
    try {
      const intento = service.cargar();
      const resultado = intento.catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(15_000);

      expect(await resultado).toBeInstanceOf(Error);
      expect(scripts()).toHaveLength(0);
      void service.cargar();
      expect(scripts()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('si grecaptcha ya está disponible resuelve sin insertar otro script', async () => {
    ventana.grecaptcha = { render: vi.fn(), reset: vi.fn() };

    await expect(service.cargar()).resolves.toBeUndefined();
    expect(scripts()).toHaveLength(0);
  });
});
