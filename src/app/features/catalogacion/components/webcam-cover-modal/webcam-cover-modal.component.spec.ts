import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Api } from '../../../../core/api/api';
import { subirArchivoStorage } from '../../../../core/api/fn/almacenamiento/subir-archivo-storage';
import { MAX_COVER_SIZE_BYTES, WebcamCoverModalComponent } from './webcam-cover-modal.component';

describe('WebcamCoverModalComponent', () => {
  let fixture: ComponentFixture<WebcamCoverModalComponent>;
  let cerrado: ReturnType<typeof vi.fn<() => void>>;
  let coverSelected: ReturnType<typeof vi.fn<(url: string) => void>>;
  const invoke = vi.fn();

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const fondo = (): HTMLElement => el().querySelector('[data-testid="modal-backdrop"]')!;
  const botonPorTexto = (texto: string): HTMLButtonElement | undefined =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes(texto));

  beforeEach(async () => {
    invoke.mockReset();

    TestBed.configureTestingModule({
      imports: [WebcamCoverModalComponent],
      providers: [{ provide: Api, useValue: { invoke } }],
    });

    fixture = TestBed.createComponent(WebcamCoverModalComponent);
    cerrado = vi.fn<() => void>();
    coverSelected = vi.fn<(url: string) => void>();
    fixture.componentInstance.closed.subscribe(cerrado);
    fixture.componentInstance.coverSelected.subscribe(coverSelected);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture.destroy();
  });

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
    (fixture.componentInstance as unknown as { mediaStream: unknown }).mediaStream = {
      getTracks: () => [pista],
    };

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(cerrado).toHaveBeenCalledTimes(1);
    expect(pista.stop).toHaveBeenCalled();
  });

  it('modo URL: habilita Aplicar Portada con URL HTTP/HTTPS o /uploads/ y rechaza URLs inválidas o Base64', async () => {
    const btnAplicar = (): HTMLButtonElement => botonPorTexto('Aplicar Portada')!;
    const input = el().querySelector<HTMLInputElement>('#coverUrl')!;

    expect(btnAplicar().disabled).toBe(true);

    input.value = 'no-es-una-url';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(btnAplicar().disabled).toBe(true);

    input.value = 'data:image/png;base64,AAAA';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(btnAplicar().disabled).toBe(true);

    input.value = '  https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(btnAplicar().disabled).toBe(false);

    btnAplicar().click();
    expect(coverSelected).toHaveBeenCalledWith(
      'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
    );

    coverSelected.mockClear();
    input.value = '/uploads/portadas/manual.webp';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(btnAplicar().disabled).toBe(false);

    btnAplicar().click();
    expect(coverSelected).toHaveBeenCalledWith('/uploads/portadas/manual.webp');
  });

  it('modo FILE: valida tipo y tamaño (≤ 5 MB) antes de subir a MinIO y emite URL /uploads/... sin Base64', async () => {
    botonPorTexto('Archivo Local')?.click();
    fixture.detectChanges();

    const fileInput = el().querySelector<HTMLInputElement>('input[type="file"]')!;
    const setFilesAndDispatch = (file: File): void => {
      Object.defineProperty(fileInput, 'files', {
        value: [file],
        configurable: true,
      });
      fileInput.dispatchEvent(new Event('change'));
    };

    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'doc.pdf', {
      type: 'application/pdf',
    });
    setFilesAndDispatch(pdf);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(invoke).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Formato no permitido');

    const demasiadoGrande = new File([new Uint8Array(10)], 'pesada.jpg', {
      type: 'image/jpeg',
    });
    Object.defineProperty(demasiadoGrande, 'size', { value: MAX_COVER_SIZE_BYTES + 1 });
    setFilesAndDispatch(demasiadoGrande);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(invoke).not.toHaveBeenCalled();
    expect(el().textContent).toContain('5 MB');

    const imagenValida = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'portada.png', {
      type: 'image/png',
    });
    invoke.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 413,
        error: { statusCode: 413, message: 'El archivo excede el tamaño máximo permitido.' },
      }),
    );
    setFilesAndDispatch(imagenValida);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().textContent).toContain('El archivo excede el tamaño máximo permitido.');
    expect(botonPorTexto('Aplicar Portada')?.disabled).toBe(true);

    invoke.mockResolvedValueOnce({
      key: 'portadas/uuid-123.png',
      url: '/uploads/portadas/uuid-123.png',
      mimeType: 'image/png',
      size: imagenValida.size,
    });
    setFilesAndDispatch(imagenValida);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(subirArchivoStorage, {
      carpeta: 'portadas',
      body: { file: imagenValida },
    });
    expect(botonPorTexto('Aplicar Portada')?.disabled).toBe(false);

    botonPorTexto('Aplicar Portada')?.click();
    expect(coverSelected).toHaveBeenCalledWith('/uploads/portadas/uuid-123.png');
    expect(coverSelected.mock.calls[0]?.[0].startsWith('data:')).toBe(false);
  });

  it('modo WEBCAM: convierte captura de canvas a Blob/File, la sube a MinIO y emite /uploads/...', async () => {
    const trackStop = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    const drawImage = vi.fn();
    const fakeBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue({ drawImage }),
      toBlob: vi.fn((cb: (b: Blob | null) => void) => cb(fakeBlob)),
    } as unknown as HTMLCanvasElement;

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) =>
      tagName === 'canvas' ? fakeCanvas : origCreateElement(tagName),
    );

    invoke.mockResolvedValueOnce({
      key: 'portadas/cam-1.jpg',
      url: '/uploads/portadas/cam-1.jpg',
      mimeType: 'image/jpeg',
      size: fakeBlob.size,
    });

    botonPorTexto('Foto WebCam')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getUserMedia).toHaveBeenCalled();

    botonPorTexto('Tomar Fotografía Instantánea')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(drawImage).toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledWith(
      subirArchivoStorage,
      expect.objectContaining({
        carpeta: 'portadas',
        body: { file: expect.any(File) },
      }),
    );

    const archivoSubido = invoke.mock.calls[0][1].body.file as File;
    expect(archivoSubido.type).toBe('image/jpeg');

    botonPorTexto('Aplicar Portada')?.click();
    expect(coverSelected).toHaveBeenCalledWith('/uploads/portadas/cam-1.jpg');
  });
});

describe('WebcamCoverModalComponent: liberación de la cámara', () => {
  interface StreamFalso {
    stop: ReturnType<typeof vi.fn>;
    getTracks: () => { stop: ReturnType<typeof vi.fn> }[];
  }
  const mediaDevicesOriginal = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const invoke = vi.fn();
  let fixture: ComponentFixture<WebcamCoverModalComponent>;
  let getUserMedia: ReturnType<typeof vi.fn>;
  let drawImage: ReturnType<typeof vi.fn>;
  let getContext: ReturnType<typeof vi.fn>;
  let entregarBlob: (blob: Blob | null) => void;

  const streamFalso = (): StreamFalso => {
    const stop = vi.fn();
    return { stop, getTracks: () => [{ stop }] };
  };
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const boton = (texto: string): HTMLButtonElement =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes(texto))!;
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 4; vuelta += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };
  const montar = async (modo?: 'URL' | 'WEBCAM'): Promise<void> => {
    fixture = TestBed.createComponent(WebcamCoverModalComponent);
    if (modo) {
      fixture.componentRef.setInput('initialMode', modo);
    }
    fixture.detectChanges();
    await estabilizar();
  };
  const pendiente = (): { entregar: (s: StreamFalso) => void } => {
    const control = { entregar: (() => undefined) as (s: StreamFalso) => void };
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => (control.entregar = resolve)));
    return control;
  };
  const camaraActiva = (): boolean =>
    (fixture.componentInstance as unknown as { webcamActive: () => boolean }).webcamActive();

  beforeEach(() => {
    invoke.mockReset().mockResolvedValue({ url: '/uploads/portadas/x.jpg' });
    getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    drawImage = vi.fn();
    getContext = vi.fn().mockReturnValue({ drawImage });
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) =>
      tag === 'canvas'
        ? ({
            width: 0,
            height: 0,
            getContext,
            toBlob: (cb: (b: Blob | null) => void) => (entregarBlob = cb),
          } as unknown as HTMLCanvasElement)
        : origCreateElement(tag),
    );
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
    TestBed.configureTestingModule({
      imports: [WebcamCoverModalComponent],
      providers: [{ provide: Api, useValue: { invoke } }],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    if (mediaDevicesOriginal) {
      Object.defineProperty(navigator, 'mediaDevices', mediaDevicesOriginal);
    } else {
      delete (navigator as unknown as Record<string, unknown>)['mediaDevices'];
    }
  });

  it('con initialMode WEBCAM abre directo la cámara', async () => {
    getUserMedia.mockResolvedValue(streamFalso());
    await montar('WEBCAM');

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(boton('Tomar Fotografía Instantánea')).toBeDefined();
  });

  it('apaga la cámara justo después de dibujar el fotograma, antes de codificar y subir', async () => {
    const stream = streamFalso();
    getUserMedia.mockResolvedValue(stream);
    await montar('WEBCAM');
    await new Promise((resolve) => setTimeout(resolve, 120));
    const video = el().querySelector('video')!;
    expect(video.srcObject).toBe(stream);

    boton('Tomar Fotografía Instantánea').click();

    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(stream.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
    expect(invoke).not.toHaveBeenCalled();

    entregarBlob(new Blob([new Uint8Array([0xff, 0xd8])], { type: 'image/jpeg' }));
    await estabilizar();
    expect(invoke).toHaveBeenCalledWith(subirArchivoStorage, expect.anything());
  });

  it('ignora un doble clic en capturar', async () => {
    getUserMedia.mockResolvedValue(streamFalso());
    await montar('WEBCAM');
    const capturar = boton('Tomar Fotografía Instantánea');

    capturar.click();
    capturar.click();

    expect(drawImage).toHaveBeenCalledTimes(1);
  });

  it('si el canvas no da contexto 2D también apaga la cámara', async () => {
    const stream = streamFalso();
    getUserMedia.mockResolvedValue(stream);
    getContext.mockReturnValue(null);
    await montar('WEBCAM');

    boton('Tomar Fotografía Instantánea').click();
    await estabilizar();

    expect(stream.stop).toHaveBeenCalled();
    expect(camaraActiva()).toBe(false);
    expect(el().textContent).toContain('No fue posible capturar la imagen');
  });

  it('re-clicar «Foto WebCam» con la cámara activa o abriéndose no crea otro stream', async () => {
    const control = pendiente();
    await montar('WEBCAM');
    boton('Foto WebCam').click();
    const stream = streamFalso();
    control.entregar(stream);
    await estabilizar();
    boton('Foto WebCam').click();
    await estabilizar();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(stream.stop).not.toHaveBeenCalled();
  });

  it('cambiar de pestaña mientras se abre la cámara detiene el stream al llegar', async () => {
    const control = pendiente();
    await montar('WEBCAM');

    boton('Enlace URL').click();
    const stream = streamFalso();
    control.entregar(stream);
    await estabilizar();

    expect(stream.stop).toHaveBeenCalled();
    expect(camaraActiva()).toBe(false);
  });

  it('cerrar el modal mientras se abre la cámara detiene el stream al llegar', async () => {
    const control = pendiente();
    await montar('WEBCAM');

    fixture.destroy();
    const stream = streamFalso();
    control.entregar(stream);
    await new Promise((resolve) => setTimeout(resolve));

    expect(stream.stop).toHaveBeenCalled();
  });

  it('salir de la pestaña WEBCAM detiene los tracks del <video> y cancela el temporizador', async () => {
    const stream = streamFalso();
    getUserMedia.mockResolvedValue(stream);
    await montar('WEBCAM');

    boton('Archivo Local').click();
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(stream.stop).toHaveBeenCalled();
    expect(camaraActiva()).toBe(false);
    expect(el().querySelector('video')).toBeNull();
  });
});
