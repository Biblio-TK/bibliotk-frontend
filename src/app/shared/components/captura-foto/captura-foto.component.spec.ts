import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { CapturaFotoComponent, TAMANO_MAXIMO_FOTO_BYTES } from './captura-foto.component';

interface StreamFalso {
  stream: MediaStream;
  stop: ReturnType<typeof vi.fn>;
}

function crearStream(): StreamFalso {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { stream, stop };
}

function errorDom(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

describe('CapturaFotoComponent', () => {
  const getUserMedia = vi.fn<(c: MediaStreamConstraints) => Promise<MediaStream>>();
  const toBlob = vi.fn<(cb: BlobCallback, tipo?: string, calidad?: number) => void>();
  const createObjectURL = vi.fn(() => 'blob:previa');
  const revokeObjectURL = vi.fn();
  const urlOriginal = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let fixture: ComponentFixture<CapturaFotoComponent>;
  let capturadas: File[];
  let cerradas: number;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const boton = (id: string): HTMLButtonElement | null =>
    el().querySelector<HTMLButtonElement>(`[data-testid="captura-${id}"]`);
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 4; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const montar = async (): Promise<void> => {
    fixture = TestBed.createComponent(CapturaFotoComponent);
    capturadas = [];
    cerradas = 0;
    fixture.componentInstance.capturada.subscribe((foto) => capturadas.push(foto));
    fixture.componentInstance.cerrada.subscribe(() => (cerradas += 1));
    await estabilizar();
  };
  const textoError = (): string =>
    el().querySelector('[data-testid="captura-error"]')?.textContent?.trim() ?? '';

  beforeEach(() => {
    getUserMedia.mockReset();
    toBlob.mockReset().mockImplementation((cb) => cb(new Blob(['jpeg'], { type: 'image/jpeg' })));
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
      tipo?: string,
      calidad?: number,
    ) {
      toBlob(cb, tipo, calidad);
    });
    TestBed.configureTestingModule({ imports: [CapturaFotoComponent] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    URL.createObjectURL = urlOriginal.create;
    URL.revokeObjectURL = urlOriginal.revoke;
  });

  it('abre la cámara frontal y muestra la vista en vivo', async () => {
    const { stream } = crearStream();
    getUserMedia.mockResolvedValue(stream);

    await montar();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[0][0].video).toMatchObject({ facingMode: 'user' });
    const video = el().querySelector<HTMLVideoElement>('[data-testid="captura-video"]')!;
    expect(video.srcObject).toBe(stream);
    expect(video.classList.contains('hidden')).toBe(false);
    expect(boton('capturar')).not.toBeNull();
  });

  it('captura, detiene la cámara y emite un JPEG al usar la foto', async () => {
    const { stream, stop } = crearStream();
    getUserMedia.mockResolvedValue(stream);
    await montar();

    boton('capturar')!.click();
    await estabilizar();

    expect(stop).toHaveBeenCalled();
    expect(toBlob.mock.calls[0][1]).toBe('image/jpeg');
    expect(el().querySelector<HTMLImageElement>('[data-testid="captura-previa"]')?.src).toBe(
      'blob:previa',
    );

    boton('usar')!.click();
    await estabilizar();

    expect(capturadas).toHaveLength(1);
    expect(capturadas[0]).toBeInstanceOf(File);
    expect(capturadas[0].type).toBe('image/jpeg');
    expect(capturadas[0].name).toMatch(/^foto-\d+\.jpg$/);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:previa');
  });

  it('repetir descarta la captura y vuelve a abrir la cámara', async () => {
    getUserMedia.mockImplementation(() => Promise.resolve(crearStream().stream));
    await montar();
    boton('capturar')!.click();
    await estabilizar();

    boton('repetir')!.click();
    await estabilizar();

    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:previa');
    expect(boton('capturar')).not.toBeNull();
    expect(capturadas).toHaveLength(0);
  });

  it('baja la calidad hasta que la foto cabe en 2 MB', async () => {
    getUserMedia.mockResolvedValue(crearStream().stream);
    toBlob.mockImplementation((cb, _tipo, calidad) =>
      cb(new Blob([new Uint8Array(calidad! > 0.6 ? TAMANO_MAXIMO_FOTO_BYTES + 1 : 10)])),
    );
    await montar();

    boton('capturar')!.click();
    await estabilizar();
    boton('usar')!.click();

    expect(toBlob.mock.calls.map(([, , calidad]) => calidad)).toEqual([0.85, 0.7, 0.55]);
    expect(capturadas[0].size).toBe(10);
  });

  it('avisa si la foto no cabe en 2 MB ni con la calidad mínima', async () => {
    const { stream, stop } = crearStream();
    getUserMedia.mockResolvedValue(stream);
    toBlob.mockImplementation((cb) => cb(new Blob([new Uint8Array(TAMANO_MAXIMO_FOTO_BYTES + 1)])));
    await montar();

    boton('capturar')!.click();
    await estabilizar();

    expect(textoError()).toContain('demasiado grande');
    expect(stop).toHaveBeenCalled();
  });

  it('cancelar detiene la cámara y emite el cierre', async () => {
    const { stream, stop } = crearStream();
    getUserMedia.mockResolvedValue(stream);
    await montar();

    boton('cancelar')!.click();

    expect(stop).toHaveBeenCalled();
    expect(cerradas).toBe(1);
  });

  it('se cierra con Escape y con clic en el fondo', async () => {
    getUserMedia.mockResolvedValue(crearStream().stream);
    await montar();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const fondo = el().querySelector<HTMLElement>('[data-testid="captura-backdrop"]')!;
    fondo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el()
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(cerradas).toBe(2);
  });

  it('detiene la cámara al destruirse', async () => {
    const { stream, stop } = crearStream();
    getUserMedia.mockResolvedValue(stream);
    await montar();

    fixture.destroy();

    expect(stop).toHaveBeenCalled();
  });

  it('detiene el stream que llega después de destruirse', async () => {
    const { stream, stop } = crearStream();
    let resolver!: (s: MediaStream) => void;
    getUserMedia.mockReturnValue(new Promise((resolve) => (resolver = resolve)));
    await montar();

    fixture.destroy();
    resolver(stream);
    await new Promise((resolve) => setTimeout(resolve));

    expect(stop).toHaveBeenCalled();
  });

  it('explica el permiso denegado sin reintentar con otra configuración', async () => {
    getUserMedia.mockRejectedValue(errorDom('NotAllowedError'));

    await montar();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(textoError()).toContain('Permiso de cámara denegado');
    expect(boton('reintentar')).not.toBeNull();
  });

  it('prueba con cualquier cámara si la frontal no existe', async () => {
    const { stream } = crearStream();
    getUserMedia
      .mockRejectedValueOnce(errorDom('OverconstrainedError'))
      .mockResolvedValueOnce(stream);

    await montar();

    expect(getUserMedia.mock.calls[1][0]).toEqual({ video: true, audio: false });
    expect(boton('capturar')).not.toBeNull();
  });

  it('avisa cuando no hay ninguna cámara', async () => {
    getUserMedia.mockRejectedValue(errorDom('NotFoundError'));

    await montar();

    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(textoError()).toBe('No se detectó ninguna cámara conectada.');
  });

  it('pide HTTPS cuando el navegador no expone la cámara por contexto inseguro', async () => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
    vi.stubGlobal('isSecureContext', false);

    await montar();

    expect(textoError()).toContain('conexión segura (HTTPS o localhost)');
  });

  it('avisa si el navegador no soporta la cámara en un contexto seguro', async () => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
    vi.stubGlobal('isSecureContext', true);

    await montar();

    expect(textoError()).toBe('Este navegador no permite acceder a la cámara.');
  });
});
