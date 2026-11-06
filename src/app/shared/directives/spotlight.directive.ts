import { DestroyRef, Directive, ElementRef, OnInit, inject } from '@angular/core';

/**
 * Directiva global para iluminación especular reactiva (Cursor Glow / Spotlight Hover).
 * Calcula y asigna en tiempo real:
 * - `--cx`, `--cy`: coordenadas del puntero relativas a la ventana (viewport).
 * - `--mx`, `--my`: coordenadas del puntero relativas al contenedor anfitrión.
 */
@Directive({
  selector: '[appSpotlight]',
  standalone: true,
  host: {
    class: 'spotlight-surface',
  },
})
export class SpotlightDirective implements OnInit {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private frameId = 0;
  private lastEvent: PointerEvent | null = null;

  ngOnInit(): void {
    if (typeof window === 'undefined') {
      return;
    }

    const hostEl = this.el.nativeElement;

    const updateCoordinates = (): void => {
      this.frameId = 0;
      if (!this.lastEvent) {
        return;
      }

      const { clientX, clientY } = this.lastEvent;
      const rect = hostEl.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;

      hostEl.style.setProperty('--cx', `${clientX}px`);
      hostEl.style.setProperty('--cy', `${clientY}px`);
      hostEl.style.setProperty('--mx', `${mx}px`);
      hostEl.style.setProperty('--my', `${my}px`);

      // Propaga --cx y --cy al root para que capas fijas globales (como el vignette) reaccionen al cursor
      document.documentElement.style.setProperty('--cx', `${clientX}px`);
      document.documentElement.style.setProperty('--cy', `${clientY}px`);
    };

    const onPointerMove = (event: PointerEvent): void => {
      this.lastEvent = event;
      if (!this.frameId) {
        this.frameId = requestAnimationFrame(updateCoordinates);
      }
    };

    const onPointerLeave = (): void => {
      hostEl.classList.remove('is-spotlight-active');
    };

    const onPointerEnter = (): void => {
      hostEl.classList.add('is-spotlight-active');
    };

    hostEl.addEventListener('pointerenter', onPointerEnter, { passive: true });
    hostEl.addEventListener('pointermove', onPointerMove, { passive: true });
    hostEl.addEventListener('pointerleave', onPointerLeave, { passive: true });

    this.destroyRef.onDestroy(() => {
      hostEl.removeEventListener('pointerenter', onPointerEnter);
      hostEl.removeEventListener('pointermove', onPointerMove);
      hostEl.removeEventListener('pointerleave', onPointerLeave);
      if (this.frameId) {
        cancelAnimationFrame(this.frameId);
      }
    });
  }
}
