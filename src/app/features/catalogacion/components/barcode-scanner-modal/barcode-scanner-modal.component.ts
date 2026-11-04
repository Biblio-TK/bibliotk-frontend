import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  output,
  signal,
} from '@angular/core';

@Component({
  selector: 'app-barcode-scanner-modal',
  standalone: true,
  imports: [],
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
              <p class="text-xs text-slate-500">Cámara del equipo [F7]</p>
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
          @if (cameraActive()) {
            <video
              #videoElement
              autoplay
              playsinline
              muted
              class="w-full h-full object-cover"
            ></video>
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
                Alinee el código ISBN / Barcode aquí
              </span>
            </div>
          } @else {
            <div class="text-center p-6 text-slate-400">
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

        <!-- Acciones y Simulación de Prueba rápida -->
        <div class="mt-4 pt-3 border-t border-slate-200/80">
          <p class="text-[11px] font-mono text-slate-500 mb-2 font-semibold">
            PROBAR LECTURA RÁPIDA (SIMULACIÓN DE PISTOLA LECTORA):
          </p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              (click)="simulateScan('9780134494166')"
              class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs font-semibold transition-colors cursor-pointer"
            >
              978-0134494166 (Clean Code)
            </button>
            <button
              type="button"
              (click)="simulateScan('9780201633610')"
              class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs font-semibold transition-colors cursor-pointer"
            >
              978-0201633610 (Design Patterns)
            </button>
            <button
              type="button"
              (click)="simulateScan('9780262033848')"
              class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs font-semibold transition-colors cursor-pointer"
            >
              978-0262033848 (Algorithms)
            </button>
          </div>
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
export class BarcodeScannerModalComponent implements OnInit, OnDestroy {
  public readonly codeScanned = output<string>();
  public readonly closed = output<void>();

  @ViewChild('videoElement') videoElement?: ElementRef<HTMLVideoElement>;

  protected readonly cameraActive = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  private mediaStream: MediaStream | null = null;

  ngOnInit(): void {
    this.startCamera();
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  protected async startCamera(): Promise<void> {
    this.errorMessage.set(null);
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        this.cameraActive.set(true);

        setTimeout(() => {
          if (this.videoElement?.nativeElement && this.mediaStream) {
            this.videoElement.nativeElement.srcObject = this.mediaStream;
          }
        }, 100);
      } else {
        this.errorMessage.set('Navegador no soporta acceso directo a cámara web.');
      }
    } catch {
      this.errorMessage.set('Permiso de cámara denegado o dispositivo sin cámara.');
    }
  }

  protected stopCamera(): void {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    this.cameraActive.set(false);
  }

  protected simulateScan(isbn: string): void {
    this.stopCamera();
    this.codeScanned.emit(isbn);
  }

  protected closeModal(): void {
    this.stopCamera();
    this.closed.emit();
  }
}
