import { Directive, ElementRef, effect, inject, input } from '@angular/core';
import { resolverUrlArchivo } from '../utils/archivo-url';

/**
 * Recurso placeholder oficial de Biblio-TK para libros sin portada remota
 * o cuya carga de imagen falle (RF-12 / Sección 16.3).
 */
export const OFFICIAL_BOOK_COVER_PLACEHOLDER = '/images/book-placeholder.svg';

const LEGACY_BOOK_COVER_PLACEHOLDERS = new Set([
  '/assets/images/book-placeholder.webp',
  'assets/images/book-placeholder.webp',
]);

/**
 * Indica si una URL de portada representa vacío o cualquiera de los recursos
 * placeholder oficiales de Biblio-TK (incluyendo el `.webp` legado en BD).
 */
export function esPlaceholderPortadaLibro(url: string | null | undefined): boolean {
  const normalizada = url?.trim() ?? '';
  if (!normalizada) {
    return true;
  }
  return (
    normalizada === OFFICIAL_BOOK_COVER_PLACEHOLDER ||
    normalizada === 'images/book-placeholder.svg' ||
    LEGACY_BOOK_COVER_PLACEHOLDERS.has(normalizada) ||
    normalizada.endsWith('/images/book-placeholder.svg') ||
    normalizada.endsWith('/assets/images/book-placeholder.webp')
  );
}

/**
 * Directiva reutilizable para garantizar que ninguna portada de libro muestre
 * un ícono de imagen rota. Reemplaza automáticamente el `src` por el recurso
 * placeholder oficial de Biblio-TK cuando la URL viene vacía, apunta al
 * marcador genérico sin archivo o dispara el evento `(error)`.
 */
@Directive({
  selector: 'img[appBookCoverFallback]',
  standalone: true,
  host: {
    referrerpolicy: 'no-referrer',
    '(error)': 'onImageError()',
    '(load)': 'onImageLoad()',
  },
})
export class BookCoverFallbackDirective {
  private readonly elementRef = inject<ElementRef<HTMLImageElement>>(ElementRef);

  /**
   * URL de respaldo opcional. Si se omite o viene vacía, se utiliza
   * `OFFICIAL_BOOK_COVER_PLACEHOLDER`.
   */
  readonly appBookCoverFallback = input<string>('');

  /**
   * Enlace reactivo al atributo `[src]` de la imagen para reiniciar el estado
   * de respaldo cuando cambie el libro renderizado.
   */
  readonly src = input<string | null | undefined>(undefined);

  private fallbackApplied = false;

  constructor() {
    effect(() => {
      const rawSrc = this.src()?.trim() ?? '';
      const candidateSrc = resolverUrlArchivo(rawSrc) ?? rawSrc;
      const fallbackUrl = this.resolveFallbackUrl();
      const img = this.elementRef.nativeElement;

      this.fallbackApplied = false;
      delete img.dataset['fallbackApplied'];

      if (this.shouldUsePlaceholderImmediately(candidateSrc)) {
        this.applyFallback(img, fallbackUrl);
        return;
      }

      img.src = candidateSrc;
    });
  }

  protected onImageLoad(): void {
    if (this.fallbackApplied) {
      return;
    }

    const img = this.elementRef.nativeElement;
    if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
      this.applyFallback(img, this.resolveFallbackUrl());
    }
  }

  protected onImageError(): void {
    if (this.fallbackApplied) {
      return;
    }

    this.applyFallback(this.elementRef.nativeElement, this.resolveFallbackUrl());
  }

  private resolveFallbackUrl(): string {
    const customFallback = this.appBookCoverFallback().trim();
    return customFallback.length > 0 ? customFallback : OFFICIAL_BOOK_COVER_PLACEHOLDER;
  }

  private shouldUsePlaceholderImmediately(candidateSrc: string): boolean {
    return (
      !candidateSrc ||
      LEGACY_BOOK_COVER_PLACEHOLDERS.has(candidateSrc) ||
      candidateSrc.endsWith('/assets/images/book-placeholder.webp')
    );
  }

  private applyFallback(img: HTMLImageElement, fallbackUrl: string): void {
    this.fallbackApplied = true;
    img.src = fallbackUrl;
    img.dataset['fallbackApplied'] = 'true';
  }
}
