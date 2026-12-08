import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  type OnDestroy,
  type OnInit,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

export type EstadoCaptura = 'iniciando' | 'vivo' | 'previa' | 'error';

/** Límite que impone el backend a las fotografías de usuario. */
export const TAMANO_MAXIMO_FOTO_BYTES = 2 * 1024 * 1024;
const LADO_MAXIMO_PX = 1280;
const CALIDADES_JPEG = [0.85, 0.7, 0.55, 0.4];

/**
 * Modal de captura con la cámara web. Muestra la vista en vivo, permite capturar,
 * repetir o cancelar y emite la fotografía como `File` JPEG (≤ 2 MB) lista para
 * enviarse en un `multipart/form-data`. El `MediaStream` se detiene al capturar,
 * cancelar o destruir el componente.
 */
@Component({
  selector: 'app-captura-foto',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'cancelar()',
  },
  template: `
    <div
      data-testid="captura-backdrop"
      (mousedown)="alPresionarFondo($event)"
      class="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="captura-foto-titulo"
        class="w-full max-w-lg rounded-3xl bg-white p-6 border border-slate-200 shadow-2xl dark:bg-slate-900 dark:border-slate-700"
      >
        <div
          class="flex items-center justify-between pb-4 border-b border-slate-200 mb-4 dark:border-slate-800"
        >
          <div>
            <h3
              id="captura-foto-titulo"
              class="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              {{ titulo() }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Centra el rostro y captura con buena luz.
            </p>
          </div>
          <button
            type="button"
            (click)="cancelar()"
            class="p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Cerrar cámara"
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

        <div
          class="relative w-full aspect-[4/3] bg-slate-950 rounded-2xl overflow-hidden flex items-center justify-center"
        >
          <video
            #video
            data-testid="captura-video"
            autoplay
            playsinline
            muted
            class="w-full h-full object-cover -scale-x-100"
            [class.hidden]="estado() !== 'vivo'"
          ></video>
          @if (estado() === 'previa' && previaUrl()) {
            <img
              data-testid="captura-previa"
              [src]="previaUrl()"
              alt="Fotografía capturada"
              class="w-full h-full object-cover"
            />
          }
          @if (estado() === 'iniciando') {
            <p class="text-xs text-slate-300" role="status">Encendiendo cámara…</p>
          }
          @if (estado() === 'error') {
            <p
              data-testid="captura-error"
              class="px-6 text-center text-sm text-rose-200"
              role="alert"
            >
              {{ error() }}
            </p>
          }
        </div>

        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            data-testid="captura-cancelar"
            (click)="cancelar()"
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          @switch (estado()) {
            @case ('vivo') {
              <button
                type="button"
                data-testid="captura-capturar"
                (click)="capturar()"
                [disabled]="procesando()"
                class="px-5 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                Capturar
              </button>
            }
            @case ('previa') {
              <button
                type="button"
                data-testid="captura-repetir"
                (click)="repetir()"
                class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Repetir
              </button>
              <button
                type="button"
                data-testid="captura-usar"
                (click)="usarFoto()"
                class="px-5 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold cursor-pointer dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                Usar foto
              </button>
            }
            @case ('error') {
              <button
                type="button"
                data-testid="captura-reintentar"
                (click)="iniciarCamara()"
                class="px-5 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold cursor-pointer dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                Reintentar
              </button>
            }
          }
        </div>
      </div>
    </div>
  `,
})
export class CapturaFotoComponent implements OnInit, OnDestroy {
  readonly titulo = input('Tomar fotografía');
  /** Fotografía aceptada por el usuario (JPEG, ≤ 2 MB). */
  readonly capturada = output<File>();
  /** El usuario cerró el modal sin usar una fotografía. */
  readonly cerrada = output<void>();

  protected readonly estado = signal<EstadoCaptura>('iniciando');
  protected readonly error = signal('');
  protected readonly previaUrl = signal<string | null>(null);
  protected readonly procesando = signal(false);

  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private stream: MediaStream | null = null;
  private foto: Blob | null = null;
  /** Invalida aperturas de cámara que terminan después de cancelar o destruir. */
  private generacion = 0;
  private destruido = false;

  ngOnInit(): void {
    void this.iniciarCamara();
  }

  ngOnDestroy(): void {
    this.destruido = true;
    this.generacion++;
    this.detenerStream();
    this.liberarPrevia();
  }

  async iniciarCamara(): Promise<void> {
    const generacion = ++this.generacion;
    this.detenerStream();
    this.liberarPrevia();
    this.error.set('');
    this.estado.set('iniciando');

    const mediaDevices = globalThis.navigator?.mediaDevices;
    if (!mediaDevices?.getUserMedia) {
      this.mostrarError(
        globalThis.isSecureContext === false
          ? 'La cámara solo está disponible en una conexión segura (HTTPS o localhost).'
          : 'Este navegador no permite acceder a la cámara.',
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await this.abrirStream(mediaDevices);
    } catch (error) {
      if (generacion === this.generacion) {
        this.mostrarError(describirErrorCamara(error));
      }
      return;
    }

    if (generacion !== this.generacion || this.destruido) {
      detenerTracks(stream);
      return;
    }

    this.stream = stream;
    const video = this.video().nativeElement;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    try {
      await video.play();
    } catch {
      // `autoplay` cubre los navegadores que rechazan play() sin gesto del usuario.
    }
    if (generacion === this.generacion) {
      this.estado.set('vivo');
    }
  }

  async capturar(): Promise<void> {
    if (this.estado() !== 'vivo' || this.procesando()) {
      return;
    }
    this.procesando.set(true);
    try {
      const blob = await comprimirFotograma(this.video().nativeElement);
      if (this.destruido) {
        return;
      }
      this.detenerStream();
      this.foto = blob;
      this.previaUrl.set(URL.createObjectURL(blob));
      this.estado.set('previa');
    } catch (error) {
      if (!this.destruido) {
        this.detenerStream();
        this.mostrarError(
          error instanceof Error ? error.message : 'No se pudo capturar la fotografía.',
        );
      }
    } finally {
      this.procesando.set(false);
    }
  }

  repetir(): void {
    void this.iniciarCamara();
  }

  usarFoto(): void {
    if (!this.foto) {
      return;
    }
    const archivo = new File([this.foto], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' });
    this.generacion++;
    this.detenerStream();
    this.liberarPrevia();
    this.capturada.emit(archivo);
  }

  cancelar(): void {
    this.generacion++;
    this.detenerStream();
    this.liberarPrevia();
    this.cerrada.emit();
  }

  protected alPresionarFondo(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancelar();
    }
  }

  private async abrirStream(mediaDevices: MediaDevices): Promise<MediaStream> {
    try {
      return await mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
    } catch (error) {
      if (esErrorDePermiso(error)) {
        throw error;
      }
      return mediaDevices.getUserMedia({ video: true, audio: false });
    }
  }

  private mostrarError(mensaje: string): void {
    this.detenerStream();
    this.error.set(mensaje);
    this.estado.set('error');
  }

  private detenerStream(): void {
    if (this.stream) {
      detenerTracks(this.stream);
      this.stream = null;
    }
    const video = this.video()?.nativeElement;
    if (video) {
      video.srcObject = null;
    }
  }

  private liberarPrevia(): void {
    const url = this.previaUrl();
    if (url) {
      URL.revokeObjectURL(url);
    }
    this.previaUrl.set(null);
    this.foto = null;
  }
}

function detenerTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

function nombreError(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : '';
}

function esErrorDePermiso(error: unknown): boolean {
  const nombre = nombreError(error);
  return (
    nombre === 'NotAllowedError' || nombre === 'SecurityError' || nombre === 'PermissionDeniedError'
  );
}

export function describirErrorCamara(error: unknown): string {
  if (esErrorDePermiso(error)) {
    return 'Permiso de cámara denegado. Habilítalo en la configuración del navegador y vuelve a intentarlo.';
  }
  switch (nombreError(error)) {
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'No se detectó ninguna cámara conectada.';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'La cámara está en uso por otra aplicación o no responde.';
    default:
      return 'No se pudo acceder a la cámara.';
  }
}

/** Dibuja el fotograma actual (reducido a 1280 px) y lo comprime a JPEG por debajo de 2 MB. */
async function comprimirFotograma(video: HTMLVideoElement): Promise<Blob> {
  const ancho = video.videoWidth || 640;
  const alto = video.videoHeight || 480;
  const escala = Math.min(1, LADO_MAXIMO_PX / Math.max(ancho, alto));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(ancho * escala);
  canvas.height = Math.round(alto * escala);
  const contexto = canvas.getContext('2d');
  if (!contexto) {
    throw new Error('Este navegador no permite procesar la fotografía.');
  }
  contexto.drawImage(video, 0, 0, canvas.width, canvas.height);

  for (const calidad of CALIDADES_JPEG) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', calidad),
    );
    if (!blob) {
      break;
    }
    if (blob.size <= TAMANO_MAXIMO_FOTO_BYTES) {
      return blob;
    }
  }
  throw new Error('La fotografía es demasiado grande. Inténtalo de nuevo.');
}
