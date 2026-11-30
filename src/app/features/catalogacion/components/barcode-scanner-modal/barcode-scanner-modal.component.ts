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
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

@Component({
  selector: 'app-barcode-scanner-modal',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md animate-fade-in"
    >
      <div
        class="liquid-glass-modal w-full max-w-lg rounded-3xl p-6 border border-white/90 shadow-2xl relative overflow-hidden"
      >
        <!-- Header -->
        <div class="flex items-center justify-between pb-4 border-b border-slate-200/80 mb-4">
          <div class="flex items-center gap-2.5">
            <div class="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
              <svg
                class="w-5 h-5"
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
              <h3 class="text-base font-bold text-slate-900">Lector Óptico de Código de Barras</h3>
              <p class="text-xs text-slate-500">Cámara del equipo [F7] · EAN-13 / ISBN / QR</p>
            </div>
          </div>
          <button
            type="button"
            (click)="closeModal()"
            class="p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Cerrar modal"
          >
            <svg
              class="w-5 h-5"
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

        <!-- Video Visor -->
        <div
          class="relative w-full h-64 bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center shadow-inner"
        >
          <video
            #videoElement
            autoplay
            playsinline
            muted
            class="w-full h-full object-cover transition-opacity"
            [class.opacity-0]="!cameraActive()"
          ></video>

          @if (cameraActive()) {
            <!-- Laser Red Line Animation -->
            <div
              class="absolute inset-x-8 h-0.5 bg-rose-500 shadow-[0_0_12px_#f43f5e] animate-pulse pointer-events-none top-1/2 -translate-y-1/2"
            ></div>
            <div
              class="absolute inset-x-12 top-8 bottom-8 border-2 border-dashed border-rose-400/60 rounded-xl pointer-events-none flex items-center justify-center"
            >
              <span
                class="bg-slate-900/80 px-3 py-1 rounded-full text-[11px] font-mono font-semibold text-rose-300 backdrop-blur-xs"
              >
                Alinee el código ISBN / Barcode / QR aquí
              </span>
            </div>
            <div
              class="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-900/75 text-[10px] font-mono text-slate-200 backdrop-blur-xs pointer-events-none"
            >
              @if (lastScanError()) {
                {{ lastScanError() }}
              } @else {
                Analizando imagen... intentos: {{ scanAttempts() }}
              }
            </div>
            @if (noCodeDetected()) {
              <div
                class="absolute top-3 left-1/2 -translate-x-1/2 w-[92%] px-3 py-2 rounded-xl bg-amber-500/95 text-amber-950 text-[11px] font-semibold text-center pointer-events-none"
              >
                No se detecta ningún código. Acerca el código de barras (no basta con mostrar los
                dígitos del ISBN) o escríbelo en el campo manual.
              </div>
            }
          } @else {
            <div
              class="absolute inset-0 text-center p-6 text-slate-400 flex flex-col justify-center"
            >
              <svg
                class="w-12 h-12 mx-auto mb-3 text-slate-600 animate-pulse"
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
              <p class="text-xs font-medium text-slate-300">
                {{ errorMessage() || 'Iniciando cámara del dispositivo...' }}
              </p>
              @if (errorMessage()) {
                <button
                  type="button"
                  (click)="startCamera()"
                  class="mt-3 px-4 py-1.5 rounded-full bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  Reintentar Cámara
                </button>
              }
            </div>
          }
        </div>

        <!-- Entrada manual de respaldo (Riesgo #2) -->
        <div class="mt-4 pt-3 border-t border-slate-200/80">
          <p class="text-[11px] font-mono text-slate-500 mb-2 font-semibold">
            ¿CÓDIGO DAÑADO O BORROSO? INGRÉSALO MANUALMENTE:
          </p>
          <div class="flex gap-2">
            <input
              type="text"
              [ngModel]="manualCodeInput()"
              (ngModelChange)="manualCodeInput.set($event)"
              (keyup.enter)="submitManualCode()"
              placeholder="O ingresa el código manualmente..."
              class="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-hidden focus:border-indigo-500"
            />
            <button
              type="button"
              (click)="submitManualCode()"
              class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Aceptar
            </button>
          </div>
          @if (manualError()) {
            <p class="text-[11px] text-rose-600 mt-1">{{ manualError() }}</p>
          }
          <p class="text-[10px] font-mono text-slate-400 mt-2">
            Formatos admitidos: EAN-13, EAN-8, CODE_128 y QR_CODE.
          </p>
        </div>

        <!-- Footer -->
        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            (click)="closeModal()"
            class="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-medium text-xs hover:bg-slate-100 transition-colors cursor-pointer"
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
  private scanControls: IScannerControls | null = null;
  private decoded = false;
  private noCodeTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly cameraActive = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly manualCodeInput = signal<string>('');
  protected readonly manualError = signal<string | null>(null);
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
    // TRY_HARDER mejora la lectura con poca luz o imágenes ligeramente borrosas.
    hints.set(DecodeHintType.TRY_HARDER, true);
    this.reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 60,
      delayBetweenScanSuccess: 60,
      tryPlayVideoTimeout: 8000,
    });

    afterNextRender(() => {
      void this.startCamera();
    });
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  protected async startCamera(allowBasicFallback = true): Promise<void> {
    this.errorMessage.set(null);
    this.manualError.set(null);
    this.scanAttempts.set(0);
    this.lastScanError.set(null);
    this.noCodeDetected.set(false);
    this.stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      this.errorMessage.set('Navegador no soporta acceso directo a cámara web.');
      return;
    }

    const video = this.videoElement()?.nativeElement;
    if (!video) {
      this.errorMessage.set('No fue posible inicializar el visor de video.');
      return;
    }

    const preferredConstraints: MediaStreamConstraints = {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    };

    try {
      this.scanControls = await this.reader.decodeFromConstraints(
        preferredConstraints,
        video,
        (result, error) => {
          this.scanAttempts.update((value) => value + 1);

          if (result?.getText()) {
            this.handleDecodedCode(result.getText());
            return;
          }

          if (error && error.name !== 'NotFoundException') {
            const detail = error.toString().slice(0, 80);
            if (this.lastScanError() !== detail) {
              this.lastScanError.set(detail);
            }
          }
        },
      );
      this.cameraActive.set(true);
      this.noCodeTimer = setTimeout(() => {
        if (!this.decoded && this.cameraActive()) {
          this.noCodeDetected.set(true);
        }
      }, 12000);
    } catch (error: unknown) {
      // En equipos sin cámara trasera, reintentamos con la primera cámara disponible.
      if (allowBasicFallback) {
        await this.startCamera(false);
        return;
      }
      this.errorMessage.set(this.describeCameraError(error));
    }
  }

  protected stopCamera(): void {
    if (this.noCodeTimer !== null) {
      clearTimeout(this.noCodeTimer);
      this.noCodeTimer = null;
    }

    this.scanControls?.stop();
    this.scanControls = null;

    const video = this.videoElement()?.nativeElement;
    const stream = video?.srcObject;
    if (video && typeof MediaStream !== 'undefined' && stream instanceof MediaStream) {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }

    this.cameraActive.set(false);
    this.noCodeDetected.set(false);
  }

  protected submitManualCode(): void {
    const code = this.manualCodeInput().trim();
    if (!code) {
      this.manualError.set('Escribe un código de barras o ISBN válido.');
      return;
    }
    this.manualError.set(null);
    this.noCodeDetected.set(false);
    this.handleDecodedCode(code);
  }

  protected closeModal(): void {
    this.stopCamera();
    this.closed.emit();
  }

  private handleDecodedCode(code: string): void {
    if (this.decoded) return;
    this.decoded = true;

    this.stopCamera();
    this.playConfirmationBeep();
    this.codeScanned.emit(code.trim());
  }

  private describeCameraError(error: unknown): string {
    const name = error instanceof Error ? error.name : '';

    switch (name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Permiso de cámara denegado. Habilita el acceso en el navegador e inténtalo de nuevo.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No se encontró ninguna cámara conectada al equipo.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'La cámara está ocupada por otra aplicación. Ciérrala y vuelve a intentarlo.';
      case 'OverconstrainedError':
        return 'La cámara no soporta la configuración solicitada. Inténtalo de nuevo.';
      default:
        return 'No se pudo iniciar la cámara. Revisa los permisos o escribe el código manualmente.';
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
