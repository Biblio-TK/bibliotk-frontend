import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  BookCoverFallbackDirective,
  OFFICIAL_BOOK_COVER_PLACEHOLDER,
  esPlaceholderPortadaLibro,
} from './book-cover-fallback.directive';
import { resolverUrlArchivo } from '../utils/archivo-url';

@Component({
  standalone: true,
  imports: [BookCoverFallbackDirective],
  template: `<img [src]="coverUrl()" appBookCoverFallback alt="Portada de prueba" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestHostComponent {
  readonly coverUrl = signal<string | null | undefined>('https://example.com/portada.jpg');
}

describe('BookCoverFallbackDirective', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
    }).compileComponents();
  });

  it('mantiene la portada remota cuando es válida', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://example.com/portada.jpg');
    expect(img.dataset['fallbackApplied']).toBeUndefined();
  });

  it('carga automáticamente el placeholder oficial cuando la portada está vacía o nula', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.componentInstance.coverUrl.set('');
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(OFFICIAL_BOOK_COVER_PLACEHOLDER);
    expect(img.dataset['fallbackApplied']).toBe('true');
  });

  it('usa /images/book-placeholder.svg como recurso placeholder oficial', () => {
    expect(OFFICIAL_BOOK_COVER_PLACEHOLDER).toBe('/images/book-placeholder.svg');
  });

  it('reemplaza inmediatamente la ruta legada book-placeholder.webp por /images/book-placeholder.svg', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.componentInstance.coverUrl.set('/assets/images/book-placeholder.webp');
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/images/book-placeholder.svg');
    expect(img.dataset['fallbackApplied']).toBe('true');
  });

  it('mantiene el recurso oficial /images/book-placeholder.svg cuando proviene del backend', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.componentInstance.coverUrl.set('/images/book-placeholder.svg');
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/images/book-placeholder.svg');
    expect(img.dataset['fallbackApplied']).toBeUndefined();
  });

  it('detecta placeholders oficiales, legados y vacíos con esPlaceholderPortadaLibro', () => {
    expect(esPlaceholderPortadaLibro(null)).toBe(true);
    expect(esPlaceholderPortadaLibro('')).toBe(true);
    expect(esPlaceholderPortadaLibro('/images/book-placeholder.svg')).toBe(true);
    expect(esPlaceholderPortadaLibro('/assets/images/book-placeholder.webp')).toBe(true);
    expect(
      esPlaceholderPortadaLibro('https://cdn.example.com/assets/images/book-placeholder.webp'),
    ).toBe(true);
    expect(esPlaceholderPortadaLibro('https://covers.openlibrary.org/b/isbn/123-L.jpg')).toBe(
      false,
    );
  });

  it('sustituye la imagen por el placeholder oficial cuando ocurre un evento error', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    img.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(img.getAttribute('src')).toBe(OFFICIAL_BOOK_COVER_PLACEHOLDER);
    expect(img.dataset['fallbackApplied']).toBe('true');
  });

  it('restablece el estado de fallback cuando cambia el src a otra portada válida', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    img.dispatchEvent(new Event('error'));
    expect(img.getAttribute('src')).toBe(OFFICIAL_BOOK_COVER_PLACEHOLDER);

    fixture.componentInstance.coverUrl.set('https://example.com/otra-portada.jpg');
    fixture.detectChanges();

    expect(img.getAttribute('src')).toBe('https://example.com/otra-portada.jpg');
    expect(img.dataset['fallbackApplied']).toBeUndefined();
  });

  it('resuelve rutas relativas /uploads/ contra apiUrl al renderizar la portada', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.componentInstance.coverUrl.set('/uploads/portadas/portada-1.jpg');
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(resolverUrlArchivo('/uploads/portadas/portada-1.jpg'));
  });

  it('incluye referrerpolicy="no-referrer" en la imagen', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('sustituye por el placeholder cuando load detecta un pixel vacío (1x1)', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 1 });
    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(img.getAttribute('src')).toBe(OFFICIAL_BOOK_COVER_PLACEHOLDER);
    expect(img.dataset['fallbackApplied']).toBe('true');
  });

  it('conserva la portada cuando load reporta dimensiones válidas', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 200 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 300 });
    img.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(img.getAttribute('src')).toBe('https://example.com/portada.jpg');
    expect(img.dataset['fallbackApplied']).toBeUndefined();
  });
});
