import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { Exception, NotFoundException } from '@zxing/library';
import { BarcodeScannerModalComponent } from './barcode-scanner-modal.component';

describe('BarcodeScannerModalComponent: cierre', () => {
  let fixture: ComponentFixture<BarcodeScannerModalComponent>;
  let cerrado: ReturnType<typeof vi.fn<() => void>>;

  const fondo = (): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector('[data-testid="modal-backdrop"]')!;

  beforeEach(async () => {
    fixture = TestBed.createComponent(BarcodeScannerModalComponent);
    cerrado = vi.fn<() => void>();
    fixture.componentInstance.closed.subscribe(cerrado);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => fixture.destroy());

  it('se cierra al hacer clic en el fondo', () => {
    fondo().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(cerrado).toHaveBeenCalledTimes(1);
  });

  it('no se cierra al hacer clic dentro del cuadro', () => {
    const cuadro = fondo().firstElementChild as HTMLElement;
    cuadro.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(cerrado).not.toHaveBeenCalled();
  });

  it('se cierra con la tecla Esc y apaga la cámara', () => {
    const pista = { stop: vi.fn() };
    (fixture.componentInstance as unknown as { activeStream: unknown }).activeStream = {
      getTracks: () => [pista],
    };

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(cerrado).toHaveBeenCalledTimes(1);
    expect(pista.stop).toHaveBeenCalled();
  });
});

describe('BarcodeScannerModalComponent: arranque de la cámara', () => {
  interface PistaFalsa {
    stop: ReturnType<typeof vi.fn>;
    getSettings: () => { deviceId: string };
  }
  interface StreamFalso {
    id: string;
    pista: PistaFalsa;
    getTracks: () => PistaFalsa[];
    getVideoTracks: () => PistaFalsa[];
  }

  let fixture: ComponentFixture<BarcodeScannerModalComponent>;
  let getUserMedia: ReturnType<typeof vi.fn>;
  let enumerateDevices: ReturnType<typeof vi.fn>;
  let permiso: { state: PermissionState; onchange: (() => void) | null };
  const mediaDevicesOriginal = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const permissionsOriginal = Object.getOwnPropertyDescriptor(navigator, 'permissions');

  const streamFalso = (id: string): StreamFalso => {
    const pista: PistaFalsa = { stop: vi.fn(), getSettings: () => ({ deviceId: id }) };
    return { id, pista, getTracks: () => [pista], getVideoTracks: () => [pista] };
  };
  const errorDom = (name: string): DOMException => new DOMException(name, name);
  const texto = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const video = (): HTMLVideoElement =>
    (fixture.nativeElement as HTMLElement).querySelector('video')!;
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 5; vuelta += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };
  const montar = async (): Promise<void> => {
    fixture = TestBed.createComponent(BarcodeScannerModalComponent);
    fixture.detectChanges();
    await estabilizar();
  };

  beforeEach(() => {
    getUserMedia = vi.fn();
    enumerateDevices = vi.fn().mockResolvedValue([
      { kind: 'videoinput', deviceId: 'webcam-integrada', label: 'Integrada' },
      { kind: 'audioinput', deviceId: 'mic', label: 'Micrófono' },
    ]);
    permiso = { state: 'prompt', onchange: null };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue(permiso) },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(BrowserMultiFormatReader.prototype, 'decodeFromVideoElement').mockResolvedValue({
      stop: vi.fn(),
    } as IScannerControls);
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    for (const [nombre, original] of [
      ['mediaDevices', mediaDevicesOriginal],
      ['permissions', permissionsOriginal],
    ] as const) {
      if (original) {
        Object.defineProperty(navigator, nombre, original);
      } else {
        delete (navigator as unknown as Record<string, unknown>)[nombre];
      }
    }
  });

  it('reproduce el stream en el <video> y empieza a decodificar', async () => {
    const stream = streamFalso('trasera');
    getUserMedia.mockResolvedValue(stream);

    await montar();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: { ideal: 'environment' } }),
      }),
    );
    expect(video().srcObject).toBe(stream);
    expect(video().muted).toBe(true);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(BrowserMultiFormatReader.prototype.decodeFromVideoElement).toHaveBeenCalledWith(
      video(),
      expect.any(Function),
    );
    expect(texto()).toContain('Alinee el código');
  });

  it('no muestra como error los cuadros sin código, aunque la clase venga renombrada', async () => {
    getUserMedia.mockResolvedValue(streamFalso('trasera'));
    await montar();
    const decodificar = vi.mocked(BrowserMultiFormatReader.prototype.decodeFromVideoElement);
    const alLeer = decodificar.mock.calls[0][1];
    const controles = { stop: vi.fn() } as IScannerControls;
    const renombrado = Object.assign(
      new Error('No MultiFormat Readers were able to detect the code.'),
      {
        name: 'NotFoundException2',
      },
    );

    alLeer(undefined, new NotFoundException(), controles);
    alLeer(undefined, renombrado as unknown as Exception, controles);
    fixture.detectChanges();
    expect(texto()).not.toContain('NotFoundException');
    expect(texto()).toContain('Analizando imagen');

    alLeer(undefined, new Exception('Fallo real del lector'), controles);
    fixture.detectChanges();
    expect(texto()).toContain('Fallo real del lector');
  });

  it('cae a {video: true} y luego a cada cámara si la webcam rechaza las restricciones', async () => {
    const stream = streamFalso('webcam-integrada');
    getUserMedia
      .mockRejectedValueOnce(errorDom('OverconstrainedError'))
      .mockRejectedValueOnce(errorDom('NotReadableError'))
      .mockResolvedValueOnce(stream);

    await montar();

    expect(getUserMedia.mock.calls.map(([restricciones]) => restricciones)).toEqual([
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: expect.anything() }),
      }),
      { video: true, audio: false },
      { video: { deviceId: { exact: 'webcam-integrada' } }, audio: false },
    ]);
    expect(video().srcObject).toBe(stream);
    expect(texto()).toContain('Alinee el código');
  });

  it('no insiste con otras restricciones si el permiso fue denegado y explica cómo habilitarlo', async () => {
    getUserMedia.mockRejectedValue(errorDom('NotAllowedError'));

    await montar();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(texto()).toContain('Permiso de cámara bloqueado');
    expect(texto()).toContain('Cámara → Permitir');
    expect(texto()).toContain('Reintentar Cámara');
  });

  it('avisa si no hay ninguna cámara conectada', async () => {
    getUserMedia.mockRejectedValue(errorDom('NotFoundError'));
    enumerateDevices.mockResolvedValue([]);

    await montar();

    expect(texto()).toContain('No se encontró ninguna cámara');
  });

  it('no abre la cámara dos veces cuando el usuario acepta el permiso durante el arranque', async () => {
    let entregar: (stream: StreamFalso) => void = () => undefined;
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => (entregar = resolve)));

    await montar();
    permiso.state = 'granted';
    permiso.onchange?.();
    const stream = streamFalso('trasera');
    entregar(stream);
    await estabilizar();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(video().srcObject).toBe(stream);
    expect(stream.pista.stop).not.toHaveBeenCalled();
    expect(texto()).toContain('Alinee el código');
  });

  it('libera el stream de un arranque que quedó superado por otro', async () => {
    let entregarPrimero: (stream: StreamFalso) => void = () => undefined;
    const segundo = streamFalso('externa');
    getUserMedia
      .mockReturnValueOnce(new Promise((resolve) => (entregarPrimero = resolve)))
      .mockResolvedValueOnce(segundo);

    await montar();
    const reintentar = (
      fixture.componentInstance as unknown as { startCamera: () => Promise<void> }
    ).startCamera.bind(fixture.componentInstance);
    await reintentar();
    const primero = streamFalso('trasera');
    entregarPrimero(primero);
    await estabilizar();

    expect(primero.pista.stop).toHaveBeenCalled();
    expect(video().srcObject).toBe(segundo);
    expect(segundo.pista.stop).not.toHaveBeenCalled();
  });

  it('al destruirse durante el arranque detiene el stream que llega después', async () => {
    let entregar: (stream: StreamFalso) => void = () => undefined;
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => (entregar = resolve)));
    await montar();

    fixture.destroy();
    const stream = streamFalso('trasera');
    entregar(stream);
    await new Promise((resolve) => setTimeout(resolve));

    expect(stream.pista.stop).toHaveBeenCalled();
  });

  it('al leer un código invalida un arranque pendiente y detiene su stream', async () => {
    let entregar: (stream: StreamFalso) => void = () => undefined;
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => (entregar = resolve)));
    await montar();
    const leidos: string[] = [];
    fixture.componentInstance.codeScanned.subscribe((codigo) => leidos.push(codigo));

    (
      fixture.componentInstance as unknown as { handleDecodedCode: (codigo: string) => void }
    ).handleDecodedCode('9780000000002');
    const stream = streamFalso('trasera');
    entregar(stream);
    await estabilizar();

    expect(leidos).toEqual(['9780000000002']);
    expect(stream.pista.stop).toHaveBeenCalled();
  });
});
