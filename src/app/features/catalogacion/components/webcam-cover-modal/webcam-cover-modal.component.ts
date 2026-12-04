import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-webcam-cover-modal',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeModal()',
  },
  template: `
    <div
      data-testid="modal-backdrop"
      (mousedown)="onBackdropMouseDown($event)"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md animate-fade-in"
    >
      <div
        class="liquid-glass-modal w-full max-w-lg rounded-3xl border border-white/90 bg-white/95 p-6 shadow-2xl relative overflow-hidden dark:border-slate-700 dark:bg-slate-900/95"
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
                class="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              >
                <path
                  d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
                />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </div>
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-slate-100">
                Cargar / Capturar Portada
              </h3>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                Seleccione el origen de la carátula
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

        <!-- Mode Selector Tabs -->
        <div
          class="mb-4 flex rounded-2xl bg-slate-100 p-1 font-mono text-xs font-semibold dark:bg-slate-800"
        >
          <button
            type="button"
            (click)="setMode('URL')"
            class="flex-1 cursor-pointer rounded-xl py-2 text-center transition-all"
            [class]="
              mode() === 'URL'
                ? 'bg-white text-indigo-900 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                : 'text-slate-500 dark:text-slate-400'
            "
          >
            Enlace URL
          </button>
          <button
            type="button"
            (click)="setMode('FILE')"
            class="flex-1 cursor-pointer rounded-xl py-2 text-center transition-all"
            [class]="
              mode() === 'FILE'
                ? 'bg-white text-indigo-900 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                : 'text-slate-500 dark:text-slate-400'
            "
          >
            Archivo Local
          </button>
          <button
            type="button"
            (click)="setMode('WEBCAM')"
            class="flex-1 cursor-pointer rounded-xl py-2 text-center transition-all"
            [class]="
              mode() === 'WEBCAM'
                ? 'bg-white text-indigo-900 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                : 'text-slate-500 dark:text-slate-400'
            "
          >
            Foto WebCam
          </button>
        </div>

        <!-- Mode content -->
        @if (mode() === 'URL') {
          <div class="space-y-3">
            <label for="coverUrl" class="block text-xs font-bold text-slate-700 dark:text-slate-200"
              >URL Directa de Imagen</label
            >
            <input
              id="coverUrl"
              type="text"
              [ngModel]="imageUrl()"
              (ngModelChange)="imageUrl.set($event)"
              name="coverUrl"
              placeholder="https://ejemplo.com/portada.jpg"
              class="w-full rounded-xl border border-slate-200 bg-[#f8f9fa] px-4 py-2.5 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
            />
            @if (imageUrl()) {
              <div class="mt-3 text-center">
                <p class="mb-1 text-[11px] text-slate-500 dark:text-slate-400">Previsualización:</p>
                <img
                  [src]="imageUrl()"
                  alt="Vista previa URL"
                  class="mx-auto h-40 w-28 rounded-lg border border-slate-200 object-cover shadow-md dark:border-slate-700"
                  (error)="onImageError()"
                />
              </div>
            }
          </div>
        } @else if (mode() === 'FILE') {
          <div
            class="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 p-6 text-center transition-colors hover:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-indigo-400"
            role="button"
            tabindex="0"
            (click)="fileInput.click()"
            (keydown.enter)="fileInput.click()"
            (keydown.space)="fileInput.click()"
          >
            <input
              #fileInput
              type="file"
              accept="image/*"
              class="hidden"
              (change)="onFileSelected($event)"
            />
            <svg
              class="mx-auto mb-2 h-10 w-10 text-indigo-500 dark:text-indigo-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <p class="text-xs font-bold text-slate-800 dark:text-slate-100">
              Haz clic para buscar o arrastra la imagen
            </p>
            <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Soporta PNG, JPG o WEBP (Máx 5MB)
            </p>
          </div>
        } @else if (mode() === 'WEBCAM') {
          <div class="space-y-3 text-center">
            <div
              class="relative w-full h-56 bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center"
            >
              @if (webcamActive()) {
                <video
                  #videoElement
                  autoplay
                  playsinline
                  muted
                  class="w-full h-full object-cover"
                ></video>
              } @else {
                <div class="p-4 text-slate-400">
                  <p class="text-xs">Camara web inactiva</p>
                  <button
                    type="button"
                    (click)="startWebcam()"
                    class="mt-2 px-4 py-1.5 rounded-full bg-indigo-600 text-white text-xs font-semibold"
                  >
                    Encender Cámara
                  </button>
                </div>
              }
            </div>
            @if (webcamActive()) {
              <button
                type="button"
                (click)="takeSnapshot()"
                class="px-5 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-md flex items-center justify-center gap-2 mx-auto cursor-pointer"
              >
                <span class="w-3 h-3 rounded-full bg-white animate-ping"></span>
                Tomar Fotografía Instantánea
              </button>
            }
          </div>
        }

        <!-- Footer -->
        <div
          class="mt-6 flex justify-end gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800"
        >
          <button
            type="button"
            (click)="closeModal()"
            class="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            (click)="confirmSelection()"
            [disabled]="!selectedCoverUrl()"
            class="px-5 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold shadow-md disabled:opacity-40 cursor-pointer dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            Aplicar Portada
          </button>
        </div>
      </div>
    </div>
  `,
})
export class WebcamCoverModalComponent implements OnDestroy {
  public readonly coverSelected = output<string>();
  public readonly closed = output<void>();

  @ViewChild('videoElement') videoElement?: ElementRef<HTMLVideoElement>;

  protected readonly mode = signal<'URL' | 'FILE' | 'WEBCAM'>('URL');
  protected readonly imageUrl = signal<string>('');
  protected readonly selectedCoverUrl = signal<string | null>(null);
  protected readonly webcamActive = signal<boolean>(false);

  private mediaStream: MediaStream | null = null;

  ngOnDestroy(): void {
    this.stopWebcam();
  }

  protected setMode(newMode: 'URL' | 'FILE' | 'WEBCAM'): void {
    this.mode.set(newMode);
    if (newMode !== 'WEBCAM') {
      this.stopWebcam();
    } else {
      this.startWebcam();
    }
  }

  protected async startWebcam(): Promise<void> {
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480 },
        });
        this.webcamActive.set(true);

        setTimeout(() => {
          if (this.videoElement?.nativeElement && this.mediaStream) {
            this.videoElement.nativeElement.srcObject = this.mediaStream;
          }
        }, 100);
      }
    } catch {
      this.webcamActive.set(false);
    }
  }

  protected stopWebcam(): void {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    this.webcamActive.set(false);
  }

  protected takeSnapshot(): void {
    if (!this.videoElement?.nativeElement) return;
    const video = this.videoElement.nativeElement;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      this.selectedCoverUrl.set(dataUrl);
      this.stopWebcam();
    }
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        if (result) {
          this.selectedCoverUrl.set(result);
        }
      };
      reader.readAsDataURL(file);
    }
  }

  protected onImageError(): void {
    // Si falla la URL
  }

  protected confirmSelection(): void {
    const url = this.mode() === 'URL' ? this.imageUrl() : this.selectedCoverUrl();
    if (url) {
      this.coverSelected.emit(url);
    }
    this.stopWebcam();
  }

  protected closeModal(): void {
    this.stopWebcam();
    this.closed.emit();
  }

  /** Cierra solo si el clic empieza en el fondo, no dentro del cuadro. */
  protected onBackdropMouseDown(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }
}
