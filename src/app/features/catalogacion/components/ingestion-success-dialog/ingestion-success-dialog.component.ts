import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import type { CreatedBookBatchResponseDto } from '../../../../core/api/models/created-book-batch-response-dto';
import { etiquetaUbicacion } from '../../services/ubicaciones-inventario.service';

const DURACION_FEEDBACK_COPIA_MS = 2500;

/** Diálogo persistente con el resumen, códigos BTK y ubicaciones tras un alta exitosa. */
@Component({
  selector: 'app-ingestion-success-dialog',
  standalone: true,
  imports: [DialogModule],
  templateUrl: './ingestion-success-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IngestionSuccessDialogComponent {
  readonly result = input<CreatedBookBatchResponseDto | null>(null);
  readonly closed = output<void>();
  readonly registerAnother = output<void>();
  readonly goToInventory = output<void>();

  private readonly destroyRef = inject(DestroyRef);
  private copiaTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly visible = computed(() => this.result() !== null);
  protected readonly totalCopias = computed(() => this.result()?.copies.length ?? 0);
  protected readonly esLibroExistente = computed(() => Boolean(this.result()?.reusedExistingBook));
  protected readonly signatura = computed(
    () => this.result()?.copies[0]?.signaturaTopografica ?? null,
  );

  protected readonly copiado = signal<boolean>(false);
  protected readonly errorCopiado = signal<boolean>(false);
  protected readonly etiquetaUbicacion = etiquetaUbicacion;

  constructor() {
    effect(() => {
      this.result();
      this.limpiarEstadoCopia();
    });
    this.destroyRef.onDestroy(() => this.limpiarTimerCopia());
  }

  protected async copiarCodigos(): Promise<void> {
    const batch = this.result();
    if (!batch || batch.copies.length === 0) {
      return;
    }

    const texto = batch.copies.map((copy) => copy.codigoInventario).join('\n');
    this.limpiarTimerCopia();

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        this.copiarConTextarea(texto);
      }
      this.copiado.set(true);
      this.errorCopiado.set(false);
      this.copiaTimer = setTimeout(() => {
        this.copiado.set(false);
        this.copiaTimer = null;
      }, DURACION_FEEDBACK_COPIA_MS);
    } catch {
      this.copiado.set(false);
      this.errorCopiado.set(true);
    }
  }

  protected onCerrar(): void {
    this.closed.emit();
  }

  protected onRegistrarOtro(): void {
    this.registerAnother.emit();
  }

  protected onIrAlInventario(): void {
    this.goToInventory.emit();
  }

  private limpiarEstadoCopia(): void {
    this.limpiarTimerCopia();
    this.copiado.set(false);
    this.errorCopiado.set(false);
  }

  private limpiarTimerCopia(): void {
    if (this.copiaTimer !== null) {
      clearTimeout(this.copiaTimer);
      this.copiaTimer = null;
    }
  }

  private copiarConTextarea(texto: string): void {
    if (typeof document === 'undefined') {
      throw new Error('Portapapeles no disponible.');
    }
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const copiado = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (!copiado) {
      throw new Error('No se pudo copiar al portapapeles.');
    }
  }
}
