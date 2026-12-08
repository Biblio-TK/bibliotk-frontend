import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import {
  BarcodeFormat,
  ChecksumException,
  DecodeHintType,
  FormatException,
  NotFoundException,
} from '@zxing/library';

interface NativeDetectedBarcode {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeDetectedBarcode[]>;
}

type NativeBarcodeDetectorConstructor = new (options?: {
  formats?: string[];
}) => NativeBarcodeDetector;

@Component({
  selector: 'app-barcode-scanner-modal',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:paste)': 'onPasteImage($event)',
    '(document:keydown.escape)': 'closeModal()',
  },
  template: `
    <div
      data-testid="modal-backdrop"
      (mousedown)="onBackdropMouseDown($event)"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-md animate-fade-in"
    >
      <div
        class="liquid-glass-modal relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/90 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <!-- Header -->
        <div
          class="mb-4 flex items-center justify-between border-b border-slate-200/80 pb-4 dark:border-slate-800"
        >
          <div class="flex items-center gap-2.5">
            <div
              class="rounded-xl border border-indigo-200 bg-indigo-50 p-2 text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <svg
                class="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              >
                <path
                  d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"
                />
                <rect width="10" height="6" x="7" y="9" rx="1" />
              </svg>
            </div>
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">
                Lector Óptico de Código y QR
              </h3>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                Cámara web o imagen · EAN-13 / CODE-128 / QR
              </p>
            </div>
          </div>
          <button
            type="button"
            (click)="closeModal()"
            class="cursor-pointer rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Cerrar modal"
          >
            <svg
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        @if (availableCameras().length > 1) {
          <div class="mb-3 flex items-center gap-2">
            <label
              for="selector-camara"
              class="text-xs font-semibold text-slate-600 dark:text-slate-300"
              >Cámara:</label
            >
            <select
              id="selector-camara"
              [ngModel]="selectedDeviceId()"
              (ngModelChange)="onCameraChange($event)"
              class="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              @for (cam of availableCameras(); track cam.deviceId; let idx = $index) {
                <option [value]="cam.deviceId">
                  {{ cam.label || 'Cámara ' + (idx + 1) }}
                </option>
              }
            </select>
          </div>
        }

        <!-- Video Visor -->
        <div
          class="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-inner"
        >
          <video
            #videoElement
            autoplay
            playsinline
            muted
            class="h-full w-full object-cover transition-opacity"
            [class.opacity-0]="!cameraActive()"
          ></video>

          @if (cameraActive()) {
            <div
              class="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-rose-500 shadow-[0_0_12px_#f43f5e]"
            ></div>
            <div
              class="pointer-events-none absolute inset-x-12 top-8 bottom-8 flex items-center justify-center rounded-xl border-2 border-dashed border-rose-400/60"
            >
              <span
                class="rounded-full bg-slate-900/80 px-3 py-1 font-mono text-[11px] font-semibold text-rose-300 backdrop-blur-xs"
              >
                Alinee el código de barras o QR aquí
              </span>
            </div>
            <div
              class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/75 px-3 py-1 font-mono text-[10px] text-slate-200 backdrop-blur-xs"
            >
              @if (lastScanError()) {
                {{ lastScanError() }}
              } @else {
                Analizando imagen... lecturas: {{ scanAttempts() }}
              }
            </div>
            @if (noCodeDetected()) {
              <div
                class="pointer-events-none absolute top-3 left-1/2 w-[92%] -translate-x-1/2 rounded-xl bg-amber-500/95 px-3 py-2 text-center text-[11px] font-semibold text-amber-950"
              >
                No se detecta ningún código. Acerca el QR o código de barras, sube una imagen o
                escríbelo abajo.
              </div>
            }
          } @else {
            <div
              class="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-slate-400"
            >
              <svg
                class="mx-auto mb-2.5 h-10 w-10 text-slate-500"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
              >
                <path
                  d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
                />
                <circle cx="12" cy="13" r="4" />
              </svg>
              <p class="text-xs font-semibold text-slate-200">
                {{ errorMessage() || 'Iniciando cámara del dispositivo...' }}
              </p>
              @if (permissionBlocked()) {
                <p class="mt-1.5 max-w-sm text-[11px] leading-relaxed text-slate-400">
                  Haz clic en el icono de ajustes a la izquierda de la URL (<span
                    class="font-mono text-slate-300"
                    >localhost:4200</span
                  >), cambia <strong class="text-white">Cámara → Permitir</strong> y pulsa
                  Reintentar (o sube una captura del código).
                </p>
              }
              @if (errorMessage()) {
                <div class="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    (click)="startCamera()"
                    class="cursor-pointer rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    Reintentar Cámara
                  </button>
                  <button
                    type="button"
                    (click)="fileInput.click()"
                    class="cursor-pointer rounded-full border border-slate-600 bg-slate-800 px-4 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                  >
                    Subir imagen de QR / código
                  </button>
                </div>
              }
            </div>
          }
        </div>

        <!-- Lectura por archivo de imagen (funciona incluso sin cámara) -->
        <input
          #fileInput
          type="file"
          accept="image/*"
          class="hidden"
          (change)="onImageSelected($event)"
        />
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            (click)="fileInput.click()"
            [disabled]="decodingImage()"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <i
              class="pi pi-image text-xs text-indigo-600 dark:text-indigo-400"
              aria-hidden="true"
            ></i>
            <span>
              {{
                decodingImage()
                  ? 'Leyendo imagen…'
                  : 'Leer QR / código desde imagen o captura (Ctrl+V)'
              }}
            </span>
          </button>
          @if (imageError()) {
            <span class="text-[11px] font-medium text-rose-600 dark:text-rose-400">{{
              imageError()
            }}</span>
          }
        </div>

        <!-- Entrada manual de respaldo -->
        <div class="mt-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <label
            for="entrada-manual-escaner"
            class="mb-2 block font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400"
          >
            ¿CÓDIGO DAÑADO O SIN CÁMARA? INGRÉSALO MANUALMENTE:
          </label>
          <div class="flex gap-2">
            <input
              id="entrada-manual-escaner"
              type="text"
              [ngModel]="manualCodeInput()"
              (ngModelChange)="manualCodeInput.set($event)"
              (keyup.enter)="submitManualCode()"
              placeholder="Ej. BTK-2026-MUFEM4, ISBN o código del ticket..."
              class="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
            <button
              type="button"
              (click)="submitManualCode()"
              class="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              Aceptar
            </button>
          </div>
          @if (manualError()) {
            <p class="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{{ manualError() }}</p>
          }
        </div>

        <!-- Footer -->
        <div class="mt-4 flex justify-end gap-2">
          <button
            type="button"
            (click)="closeModal()"
            class="cursor-pointer rounded-xl border border-slate-200 px-5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  `,
})
export class BarcodeScannerModalComponent implements OnDestroy {
  public readonly codeScanned = output<string>();
  public readonly closed = output<void>();

  private readonly videoElement = viewChild<ElementRef<HTMLVideoElement>>('videoElement');
  private readonly reader: BrowserMultiFormatReader;
  private readonly nativeDetector: NativeBarcodeDetector | null;
  private scanControls: IScannerControls | null = null;
  private activeStream: MediaStream | null = null;
  private nativeScanTimer: ReturnType<typeof setInterval> | null = null;
  private noCodeTimer: ReturnType<typeof setTimeout> | null = null;
  private permissionStatus: PermissionStatus | null = null;
  private decoded = false;
  /** Cada arranque recibe un número; un arranque superado por otro libera su stream y se detiene. */
  private startGeneration = 0;
  private starting = false;

  protected readonly cameraActive = signal<boolean>(false);
  protected readonly permissionBlocked = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly availableCameras = signal<MediaDeviceInfo[]>([]);
  protected readonly selectedDeviceId = signal<string>('');
  protected readonly manualCodeInput = signal<string>('');
  protected readonly manualError = signal<string | null>(null);
  protected readonly decodingImage = signal<boolean>(false);
  protected readonly imageError = signal<string | null>(null);
  protected readonly scanAttempts = signal(0);
  protected readonly lastScanError = signal<string | null>(null);
  protected readonly noCodeDetected = signal(false);

  constructor() {
    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.CODE_93,
      BarcodeFormat.ITF,
      BarcodeFormat.QR_CODE,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    this.reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 75,
      delayBetweenScanSuccess: 75,
      tryPlayVideoTimeout: 8000,
    });
    this.nativeDetector = this.createNativeDetector();

    afterNextRender(() => {
      void this.watchCameraPermission();
      void this.startCamera();
    });
  }

  ngOnDestroy(): void {
    // Invalida cualquier getUserMedia() en curso: si resuelve después, sus tracks se detienen.
    this.startGeneration += 1;
    if (this.permissionStatus) {
      this.permissionStatus.onchange = null;
      this.permissionStatus = null;
    }
    this.stopCamera();
  }

  protected onCameraChange(deviceId: string): void {
    this.selectedDeviceId.set(deviceId);
    void this.startCamera();
  }

  protected async startCamera(): Promise<void> {
    const generation = ++this.startGeneration;
    this.decoded = false;
    this.errorMessage.set(null);
    this.permissionBlocked.set(false);
    this.manualError.set(null);
    this.imageError.set(null);
    this.scanAttempts.set(0);
    this.lastScanError.set(null);
    this.noCodeDetected.set(false);
    this.stopCamera();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.errorMessage.set(
        'Este navegador no permite usar la cámara (requiere HTTPS o localhost). Escribe el código o sube una imagen.',
      );
      return;
    }

    const video = this.videoElement()?.nativeElement;
    if (!video) {
      this.errorMessage.set('No fue posible inicializar el visor de video.');
      return;
    }

    this.starting = true;
    let stream: MediaStream | null = null;
    try {
      stream = await this.openMediaStream();
      if (generation !== this.startGeneration) {
        stopStream(stream);
        return;
      }
      this.activeStream = stream;

      await this.playStream(video, stream);
      if (generation !== this.startGeneration) {
        return;
      }
      this.cameraActive.set(true);
      void this.refreshCameraList(stream);

      this.scanControls = await this.reader.decodeFromVideoElement(video, (result, error) => {
        this.scanAttempts.update((value) => value + 1);

        if (result?.getText()) {
          this.handleDecodedCode(result.getText());
          return;
        }

        if (error && !isNoCodeInFrame(error)) {
          const detail = error.toString().slice(0, 80);
          if (this.lastScanError() !== detail) {
            this.lastScanError.set(detail);
          }
        }
      });
      if (generation !== this.startGeneration) {
        this.scanControls.stop();
        this.scanControls = null;
        return;
      }

      this.startNativeVideoPolling(video);
      this.noCodeTimer = setTimeout(() => {
        if (!this.decoded && this.cameraActive()) {
          this.noCodeDetected.set(true);
        }
      }, 12000);
    } catch (error: unknown) {
      if (generation !== this.startGeneration) {
        if (stream && stream !== this.activeStream) {
          stopStream(stream);
        }
        return;
      }
      this.stopCamera();
      const name = errorName(error);
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        this.permissionBlocked.set(true);
      }
      this.errorMessage.set(this.describeCameraError(error));
    } finally {
      if (generation === this.startGeneration) {
        this.starting = false;
      }
    }
  }

  protected stopCamera(): void {
    if (this.noCodeTimer !== null) {
      clearTimeout(this.noCodeTimer);
      this.noCodeTimer = null;
    }
    if (this.nativeScanTimer !== null) {
      clearInterval(this.nativeScanTimer);
      this.nativeScanTimer = null;
    }

    this.scanControls?.stop();
    this.scanControls = null;

    if (this.activeStream) {
      stopStream(this.activeStream);
      this.activeStream = null;
    }

    const video = this.videoElement()?.nativeElement;
    const stream = video?.srcObject;
    if (video && typeof MediaStream !== 'undefined' && stream instanceof MediaStream) {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }

    this.cameraActive.set(false);
    this.noCodeDetected.set(false);
  }

  protected async onImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.decodeImageFile(file);
  }

  protected async onPasteImage(event: ClipboardEvent): Promise<void> {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          await this.decodeImageFile(file);
          return;
        }
      }
    }
  }

  protected submitManualCode(): void {
    const code = this.manualCodeInput().trim();
    if (!code) {
      this.manualError.set('Escribe un código de ejemplar, ISBN o ticket válido.');
      return;
    }
    this.manualError.set(null);
    this.noCodeDetected.set(false);
    this.handleDecodedCode(code);
  }

  protected closeModal(): void {
    this.startGeneration += 1;
    this.stopCamera();
    this.closed.emit();
  }

  /** Cierra solo si el clic empieza en el fondo, no dentro del cuadro. */
  protected onBackdropMouseDown(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }

  /**
   * Prueba restricciones de la más específica a la más general: la cámara elegida, la trasera
   * (móviles), cualquier cámara y, por último, cada dispositivo enumerado. Las webcams de laptop
   * suelen rechazar `facingMode`/resolución con OverconstrainedError o NotReadableError.
   * Un permiso denegado corta la cascada porque ningún otro intento lo resolverá.
   */
  private async openMediaStream(): Promise<MediaStream> {
    const chosenId = this.selectedDeviceId();
    const intentos: MediaStreamConstraints[] = [];
    if (chosenId) {
      intentos.push({ video: { deviceId: { exact: chosenId } }, audio: false });
    }
    intentos.push(
      {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      },
      { video: true, audio: false },
    );

    let ultimoError: unknown = null;
    for (const restricciones of intentos) {
      try {
        return await navigator.mediaDevices.getUserMedia(restricciones);
      } catch (error: unknown) {
        if (isPermissionError(error)) {
          throw error;
        }
        ultimoError = error;
      }
    }

    for (const deviceId of await this.videoDeviceIds()) {
      if (deviceId === chosenId) {
        continue;
      }
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId } },
          audio: false,
        });
      } catch (error: unknown) {
        if (isPermissionError(error)) {
          throw error;
        }
        ultimoError = error;
      }
    }

    throw ultimoError ?? new DOMException('Sin cámaras', 'NotFoundError');
  }

  private async videoDeviceIds(): Promise<string[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => d.deviceId);
    } catch {
      return [];
    }
  }

  /** Enlaza el stream al `<video>` y espera a que reproduzca antes de empezar a decodificar. */
  private async playStream(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', 'true');
    video.srcObject = stream;
    try {
      await video.play();
    } catch (error: unknown) {
      // Una carga nueva interrumpe la anterior (AbortError); la generación decide si seguimos.
      if (errorName(error) !== 'AbortError') {
        throw error;
      }
    }
  }

  private async refreshCameraList(stream: MediaStream): Promise<void> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((d) => d.kind === 'videoinput');
      this.availableCameras.set(cameras);

      if (!this.selectedDeviceId()) {
        const activeDeviceId = stream.getVideoTracks()[0]?.getSettings().deviceId;
        if (activeDeviceId) {
          this.selectedDeviceId.set(activeDeviceId);
        } else if (cameras[0]?.deviceId) {
          this.selectedDeviceId.set(cameras[0].deviceId);
        }
      }
    } catch {
      // Enumeración opcional
    }
  }

  private async watchCameraPermission(): Promise<void> {
    try {
      if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
      this.permissionStatus = status;
      status.onchange = () => {
        // Al aceptar el aviso de permiso, el arranque en curso ya obtendrá el stream:
        // reiniciarlo aquí abriría la cámara dos veces y la segunda fallaría por estar ocupada.
        if (status.state === 'granted' && !this.starting && !this.cameraActive() && !this.decoded) {
          void this.startCamera();
        }
      };
    } catch {
      // Algunos navegadores no exponen el permiso 'camera' en Permissions API
    }
  }

  private startNativeVideoPolling(video: HTMLVideoElement): void {
    if (!this.nativeDetector) return;
    const detector = this.nativeDetector;

    this.nativeScanTimer = setInterval(() => {
      if (this.decoded || video.readyState < 2) return;
      void detector
        .detect(video)
        .then((codes) => {
          const hit = codes.find((c) => c.rawValue && c.rawValue.trim().length > 0);
          if (hit?.rawValue) {
            this.handleDecodedCode(hit.rawValue);
          }
        })
        .catch(() => {
          // Ignorar cuadros transitorios no legibles
        });
    }, 180);
  }

  private async decodeImageFile(file: File): Promise<void> {
    this.decodingImage.set(true);
    this.imageError.set(null);
    const objectUrl = URL.createObjectURL(file);

    try {
      const canvas = await this.renderPaddedCanvas(objectUrl);

      if (this.nativeDetector) {
        try {
          const results = await this.nativeDetector.detect(canvas);
          const found = results.find((r) => r.rawValue?.trim());
          if (found?.rawValue) {
            this.handleDecodedCode(found.rawValue);
            return;
          }
        } catch {
          // Continúa con ZXing
        }
      }

      try {
        const zxingCanvasResult = this.reader.decodeFromCanvas(canvas);
        if (zxingCanvasResult.getText()) {
          this.handleDecodedCode(zxingCanvasResult.getText());
          return;
        }
      } catch {
        // Último intento directo sobre la imagen original
      }

      const zxingImgResult = await this.reader.decodeFromImageUrl(objectUrl);
      if (zxingImgResult.getText()) {
        this.handleDecodedCode(zxingImgResult.getText());
        return;
      }

      this.imageError.set('No se encontró ningún QR o código de barras en la imagen.');
    } catch {
      this.imageError.set('No se detectó un QR o código legible en esa imagen.');
    } finally {
      URL.revokeObjectURL(objectUrl);
      this.decodingImage.set(false);
    }
  }

  private renderPaddedCanvas(imageUrl: string): Promise<HTMLCanvasElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const pad = 32;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth + pad * 2;
        canvas.height = img.naturalHeight + pad * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Sin contexto 2D'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, pad, pad);
        resolve(canvas);
      };
      img.onerror = () => reject(new Error('Imagen inválida'));
      img.src = imageUrl;
    });
  }

  private createNativeDetector(): NativeBarcodeDetector | null {
    try {
      if (typeof window === 'undefined') return null;
      const ctor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
        .BarcodeDetector;
      if (!ctor) return null;
      return new ctor({
        formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'itf'],
      });
    } catch {
      return null;
    }
  }

  private handleDecodedCode(code: string): void {
    if (this.decoded) return;
    this.decoded = true;

    this.startGeneration += 1;
    this.stopCamera();
    this.playConfirmationBeep();
    this.codeScanned.emit(code.trim());
  }

  private describeCameraError(error: unknown): string {
    const name = errorName(error);

    switch (name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Permiso de cámara bloqueado en el navegador.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No se encontró ninguna cámara conectada al equipo.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'La cámara está siendo usada por otra aplicación. Ciérrala o sube una imagen del código.';
      case 'OverconstrainedError':
        return 'Ninguna cámara aceptó la configuración solicitada. Elige otra cámara o escribe el código.';
      case 'AbortError':
        return 'La cámara se interrumpió al iniciar. Pulsa Reintentar Cámara.';
      default:
        return 'No se pudo iniciar la cámara. Revisa los permisos o usa una imagen / código manual.';
    }
  }

  private playConfirmationBeep(): void {
    try {
      if (typeof AudioContext === 'undefined') return;

      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.value = 0.08;

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.12);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
        void context.close();
      };
    } catch {
      // El pitido es confirmación opcional; no debe bloquear la lectura.
    }
  }
}

function errorName(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : '';
}

function isPermissionError(error: unknown): boolean {
  const name = errorName(error);
  return name === 'NotAllowedError' || name === 'SecurityError';
}

function stopStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

/**
 * ZXing reporta en cada cuadro sin código (o con una lectura parcial) una excepción normal:
 * no es una falla de la cámara y no debe mostrarse. Se compara por clase porque el bundler
 * puede renombrarlas (p. ej. `NotFoundException2`), y por nombre como respaldo.
 */
function isNoCodeInFrame(error: unknown): boolean {
  return (
    error instanceof NotFoundException ||
    error instanceof ChecksumException ||
    error instanceof FormatException ||
    /^(NotFound|Checksum|Format)Exception\d*$/.test(errorName(error))
  );
}
