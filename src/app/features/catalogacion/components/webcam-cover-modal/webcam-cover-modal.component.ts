import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../../../../core/api/api';
import { subirArchivoStorage } from '../../../../core/api/fn/almacenamiento/subir-archivo-storage';
import { mensajeDeError } from '../../../../core/services/api-error.util';
import { ArchivoUrlPipe } from '../../../../shared/pipes/archivo-url.pipe';

export type CoverModalMode = 'URL' | 'FILE' | 'WEBCAM';

export const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_COVER_URL_LENGTH = 2048;
export const ALLOWED_COVER_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export function esUrlPortadaValida(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_COVER_URL_LENGTH) {
    return false;
  }

  if (/^data:/i.test(trimmed)) {
    return false;
  }

  if (trimmed.startsWith('/uploads/')) {
    return !/\s/.test(trimmed) && !trimmed.includes('..');
  }

  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.trim().length > 0
    );
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-webcam-cover-modal',
  standalone: true,
  imports: [FormsModule, ArchivoUrlPipe],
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
            [disabled]="uploading()"
            class="cursor-pointer rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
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
            [disabled]="uploading()"
            (click)="setMode('URL')"
            class="flex-1 cursor-pointer rounded-xl py-2 text-center transition-all disabled:cursor-not-allowed disabled:opacity-50"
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
            [disabled]="uploading()"
            (click)="setMode('FILE')"
            class="flex-1 cursor-pointer rounded-xl py-2 text-center transition-all disabled:cursor-not-allowed disabled:opacity-50"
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
            [disabled]="uploading()"
            (click)="setMode('WEBCAM')"
            class="flex-1 cursor-pointer rounded-xl py-2 text-center transition-all disabled:cursor-not-allowed disabled:opacity-50"
            [class]="
              mode() === 'WEBCAM'
                ? 'bg-white text-indigo-900 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                : 'text-slate-500 dark:text-slate-400'
            "
          >
            Foto WebCam
          </button>
        </div>

        @if (errorMessage(); as error) {
          <div
            role="alert"
            class="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            {{ error }}
          </div>
        }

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
              (ngModelChange)="onImageUrlChange($event)"
              name="coverUrl"
              placeholder="https://ejemplo.com/portada.jpg"
              class="w-full rounded-xl border border-slate-200 bg-[#f8f9fa] px-4 py-2.5 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
            />
            @if (imageUrl().trim() && !urlValida()) {
              <p class="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Ingresa una URL HTTP/HTTPS válida o una ruta /uploads/... (máx. 2048 caracteres).
              </p>
            } @else if (urlValida()) {
              <div class="mt-3 text-center">
                <p class="mb-1 text-[11px] text-slate-500 dark:text-slate-400">Previsualización:</p>
                <img
                  [src]="imageUrl().trim() | archivoUrl"
                  alt="Vista previa URL"
                  referrerpolicy="no-referrer"
                  class="mx-auto h-40 w-28 rounded-lg border border-slate-200 object-cover shadow-md dark:border-slate-700"
                  (load)="onImageLoad($event)"
                  (error)="onImageError()"
                />
                @if (urlPreviewError()) {
                  <p class="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                    No se pudo cargar la vista previa de esta URL.
                  </p>
                }
              </div>
            }
          </div>
        } @else if (mode() === 'FILE') {
          <div class="space-y-3">
            <div
              class="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 p-6 text-center transition-colors hover:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-indigo-400"
              role="button"
              tabindex="0"
              (click)="!uploading() && fileInput.click()"
              (keydown.enter)="!uploading() && fileInput.click()"
              (keydown.space)="!uploading() && fileInput.click()"
              (dragover)="$event.preventDefault()"
              (drop)="onFileDropped($event)"
            >
              <input
                #fileInput
                type="file"
                accept="image/jpeg,image/png,image/webp"
                class="hidden"
                (change)="onFileSelected($event)"
              />
              @if (uploading()) {
                <i
                  class="pi pi-spin pi-spinner mb-2 text-2xl text-indigo-600 dark:text-indigo-400"
                  aria-hidden="true"
                ></i>
                <p class="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Subiendo portada al almacenamiento…
                </p>
              } @else {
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
              }
            </div>

            @if (selectedCoverUrl(); as uploadedUrl) {
              <div class="text-center">
                <p class="mb-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Imagen almacenada correctamente:
                </p>
                <img
                  [src]="uploadedUrl | archivoUrl"
                  alt="Vista previa portada subida"
                  class="mx-auto h-40 w-28 rounded-lg border border-slate-200 object-cover shadow-md dark:border-slate-700"
                />
              </div>
            }
          </div>
        } @else if (mode() === 'WEBCAM') {
          <div class="space-y-3 text-center">
            @if (uploading()) {
              <div
                class="flex h-56 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
              >
                <i
                  class="pi pi-spin pi-spinner text-2xl text-indigo-600 dark:text-indigo-400"
                  aria-hidden="true"
                ></i>
                <span>Subiendo captura de cámara…</span>
              </div>
            } @else if (selectedCoverUrl() && !webcamActive()) {
              <div class="space-y-3">
                <img
                  [src]="selectedCoverUrl() | archivoUrl"
                  alt="Vista previa captura webcam"
                  class="mx-auto h-48 w-36 rounded-xl border border-slate-200 object-cover shadow-md dark:border-slate-700"
                />
                <button
                  type="button"
                  (click)="startWebcam()"
                  class="cursor-pointer rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Tomar otra fotografía
                </button>
              </div>
            } @else {
              <div
                class="relative flex h-56 w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-950"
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
                    <p class="text-xs">Cámara web inactiva</p>
                    <button
                      type="button"
                      (click)="startWebcam()"
                      class="mt-2 cursor-pointer rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white"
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
                  class="mx-auto flex cursor-pointer items-center justify-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 text-xs font-semibold text-white shadow-md hover:bg-rose-700"
                >
                  <span class="w-3 h-3 rounded-full bg-white animate-ping"></span>
                  Tomar Fotografía Instantánea
                </button>
              }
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
            [disabled]="uploading()"
            class="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            (click)="confirmSelection()"
            [disabled]="!canConfirm()"
            class="px-5 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold shadow-md disabled:opacity-40 cursor-pointer dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            Aplicar Portada
          </button>
        </div>
      </div>
    </div>
  `,
})
export class WebcamCoverModalComponent implements OnInit, OnDestroy {
  private readonly api = inject(Api);

  /** Pestaña con la que abre el modal (p. ej. «Foto WebCam» abre directo la cámara). */
  public readonly initialMode = input<CoverModalMode>('URL');
  public readonly coverSelected = output<string>();
  public readonly closed = output<void>();

  @ViewChild('videoElement') videoElement?: ElementRef<HTMLVideoElement>;

  protected readonly mode = signal<CoverModalMode>('URL');
  protected readonly imageUrl = signal<string>('');
  protected readonly selectedCoverUrl = signal<string | null>(null);
  protected readonly webcamActive = signal<boolean>(false);
  protected readonly uploading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly urlPreviewError = signal<boolean>(false);

  protected readonly urlValida = computed(() => esUrlPortadaValida(this.imageUrl()));
  protected readonly canConfirm = computed(
    () =>
      !this.uploading() && (this.mode() === 'URL' ? this.urlValida() : !!this.selectedCoverUrl()),
  );

  private mediaStream: MediaStream | null = null;
  /** Invalida aperturas de cámara que resuelven después de cancelar, cambiar de pestaña o cerrar. */
  private startGeneration = 0;
  private destroyed = false;
  private webcamStarting = false;
  private attachTimer: ReturnType<typeof setTimeout> | null = null;
  private capturing = false;

  ngOnInit(): void {
    if (this.initialMode() !== 'URL') {
      this.setMode(this.initialMode());
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopWebcam();
  }

  protected setMode(newMode: CoverModalMode): void {
    if (this.uploading()) {
      return;
    }
    if (
      newMode === 'WEBCAM' &&
      this.mode() === 'WEBCAM' &&
      (this.webcamActive() || this.webcamStarting)
    ) {
      return;
    }
    this.mode.set(newMode);
    this.errorMessage.set(null);
    this.urlPreviewError.set(false);
    if (newMode !== 'WEBCAM') {
      this.stopWebcam();
    } else {
      void this.startWebcam();
    }
  }

  protected onImageUrlChange(value: string): void {
    this.imageUrl.set(value);
    this.errorMessage.set(null);
    this.urlPreviewError.set(false);
  }

  protected async startWebcam(): Promise<void> {
    // Nunca dejar un stream anterior huérfano.
    this.stopWebcam();
    const generation = this.startGeneration;
    this.errorMessage.set(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      this.errorMessage.set('El navegador no permite acceder a la cámara web.');
      return;
    }

    this.webcamStarting = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    } catch {
      if (generation === this.startGeneration && !this.destroyed) {
        this.webcamStarting = false;
        this.webcamActive.set(false);
        this.errorMessage.set('No fue posible acceder a la cámara web. Verifica los permisos.');
      }
      return;
    }

    if (generation !== this.startGeneration || this.destroyed || this.mode() !== 'WEBCAM') {
      detenerTracks(stream);
      return;
    }

    this.webcamStarting = false;
    this.mediaStream = stream;
    this.webcamActive.set(true);

    // El <video> aparece cuando `webcamActive` se refleja en la vista.
    this.attachTimer = setTimeout(() => {
      this.attachTimer = null;
      if (generation === this.startGeneration && this.videoElement?.nativeElement) {
        this.videoElement.nativeElement.srcObject = stream;
      }
    }, 100);
  }

  protected stopWebcam(): void {
    this.startGeneration += 1;
    this.webcamStarting = false;
    if (this.attachTimer !== null) {
      clearTimeout(this.attachTimer);
      this.attachTimer = null;
    }
    if (this.mediaStream) {
      detenerTracks(this.mediaStream);
      this.mediaStream = null;
    }
    const video = this.videoElement?.nativeElement;
    if (video) {
      const adjunto = video.srcObject;
      if (isStreamLike(adjunto)) {
        detenerTracks(adjunto);
      }
      video.pause();
      video.srcObject = null;
    }
    this.webcamActive.set(false);
  }

  protected async takeSnapshot(): Promise<void> {
    if (!this.videoElement?.nativeElement || this.uploading() || this.capturing) return;
    this.capturing = true;
    try {
      const video = this.videoElement.nativeElement;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        this.stopWebcam();
        this.errorMessage.set('No fue posible capturar la imagen desde la cámara.');
        return;
      }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      // El fotograma ya está en el canvas: la cámara se apaga antes de codificar y subir.
      this.stopWebcam();

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.85);
      });
      if (!blob) {
        this.errorMessage.set('No fue posible procesar la fotografía capturada.');
        return;
      }

      const file = new File([blob], `portada-webcam-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });
      await this.subirArchivoPortada(file);
    } finally {
      this.capturing = false;
    }
  }

  protected onFileDropped(event: DragEvent): void {
    event.preventDefault();
    if (this.uploading()) {
      return;
    }
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void this.subirArchivoPortada(file);
    }
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      void this.subirArchivoPortada(file);
    }
  }

  protected onImageLoad(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (img && (img.naturalWidth <= 1 || img.naturalHeight <= 1)) {
      this.urlPreviewError.set(true);
    }
  }

  protected onImageError(): void {
    this.urlPreviewError.set(true);
  }

  protected confirmSelection(): void {
    if (!this.canConfirm()) {
      return;
    }
    const url = this.mode() === 'URL' ? this.imageUrl().trim() : this.selectedCoverUrl();
    if (url) {
      this.coverSelected.emit(url);
    }
    this.stopWebcam();
  }

  protected closeModal(): void {
    if (this.uploading()) {
      return;
    }
    this.stopWebcam();
    this.closed.emit();
  }

  /** Cierra solo si el clic empieza en el fondo, no dentro del cuadro. */
  protected onBackdropMouseDown(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }

  private async subirArchivoPortada(file: File): Promise<void> {
    this.errorMessage.set(null);

    if (
      !ALLOWED_COVER_MIME_TYPES.includes(file.type as (typeof ALLOWED_COVER_MIME_TYPES)[number])
    ) {
      this.errorMessage.set('Formato no permitido. Usa una imagen JPG, PNG o WEBP.');
      return;
    }

    if (file.size <= 0 || file.size > MAX_COVER_SIZE_BYTES) {
      this.errorMessage.set('La imagen supera el tamaño máximo permitido de 5 MB.');
      return;
    }

    this.uploading.set(true);
    try {
      const respuesta = await this.api.invoke(subirArchivoStorage, {
        carpeta: 'portadas',
        body: { file },
      });
      this.selectedCoverUrl.set(respuesta.url);
    } catch (error: unknown) {
      this.selectedCoverUrl.set(null);
      this.errorMessage.set(mensajeDeError(error, 'No fue posible subir la imagen de portada.'));
    } finally {
      this.uploading.set(false);
    }
  }
}

function detenerTracks(stream: Pick<MediaStream, 'getTracks'>): void {
  stream.getTracks().forEach((track) => track.stop());
}

function isStreamLike(valor: unknown): valor is Pick<MediaStream, 'getTracks'> {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    typeof (valor as { getTracks?: unknown }).getTracks === 'function'
  );
}
