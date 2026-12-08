import { TestBed } from '@angular/core/testing';
import { OFFICIAL_BOOK_COVER_PLACEHOLDER } from '../../directives/book-cover-fallback.directive';
import { BookCardComponent, type BookCardItem } from './book-card.component';

const MOCK_BOOK: BookCardItem = {
  id: 'book-001',
  titulo: 'Clean Code: Manual de desarrollo ágil de software y arquitectura limpia',
  autor: 'Robert C. Martin',
  isbn: '9780132350884',
  editorial: 'Prentice Hall',
  anioPublicacion: 2008,
  categoria: 'Ingeniería de Software',
  formato: 'FISICO',
  portadaUrl: 'https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg',
  availableCopies: 2,
  loanedCopies: 1,
  ubicacionPasillo: 'Pasillo A-1',
  ubicacionEstante: 'Estante 2',
};

describe('BookCardComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BookCardComponent],
    }).compileComponents();
  });

  it('renderiza portada, título truncado a 2 líneas, autor, ISBN y ubicación monoespaciada', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', MOCK_BOOK);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const title = el.querySelector('h3');
    const img = el.querySelector('img') as HTMLImageElement;
    const badge = el.querySelector('app-availability-badge');

    expect(title?.textContent?.trim()).toBe(MOCK_BOOK.titulo);
    expect(title?.className).toContain('line-clamp-2');
    expect(el.textContent).toContain(MOCK_BOOK.autor);
    expect(el.textContent).toContain('ISBN 9780132350884');
    expect(el.textContent).toContain('Pasillo A-1');
    expect(el.textContent).toContain('Estante 2');
    expect(el.textContent).toContain('Ver detalle y ubicación');
    expect(img.getAttribute('src')).toBe(MOCK_BOOK.portadaUrl);
    expect(badge?.textContent).toContain('Disponible ahora');
    expect(el.textContent).not.toContain('Físico');
    expect(el.textContent).not.toContain('Digital');

    const monoElements = Array.from(el.querySelectorAll('.font-mono')).map((n) =>
      n.textContent?.trim(),
    );
    expect(monoElements.some((text) => text?.includes('ISBN 9780132350884'))).toBe(true);
    expect(monoElements.some((text) => text?.includes('Pasillo A-1'))).toBe(true);
  });

  it('reemplaza automáticamente una portada fallida por el placeholder oficial de Biblio-TK', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', MOCK_BOOK);
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    img.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(img.getAttribute('src')).toBe(OFFICIAL_BOOK_COVER_PLACEHOLDER);
  });

  it('muestra el estado "Agotado / En préstamo" cuando no hay copias disponibles', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', {
      ...MOCK_BOOK,
      availableCopies: 0,
      loanedCopies: 3,
      portadaUrl: null,
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const img = el.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(OFFICIAL_BOOK_COVER_PLACEHOLDER);
    expect(el.textContent).toContain('Agotado / En préstamo');
  });

  it('emite el evento selected al hacer clic y favoriteToggled sin disparar selected', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', MOCK_BOOK);
    fixture.detectChanges();

    let selectedBook: BookCardItem | undefined;
    let toggledId: string | undefined;

    fixture.componentInstance.selected.subscribe((book) => {
      selectedBook = book;
    });
    fixture.componentInstance.favoriteToggled.subscribe(({ bookId }) => {
      toggledId = bookId;
    });

    const favButton = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    favButton.click();
    expect(toggledId).toBe(MOCK_BOOK.id);
    expect(selectedBook).toBeUndefined();

    const article = fixture.nativeElement.querySelector('article') as HTMLElement;
    article.click();
    expect(selectedBook?.id).toBe(MOCK_BOOK.id);
  });

  it('no inventa ubicación cuando el libro no tiene ejemplar disponible', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', {
      ...MOCK_BOOK,
      ubicacionPasillo: null,
      ubicacionEstante: null,
    });
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Sin ubicación registrada');
    expect(texto).not.toContain('Pasillo A-01');
    expect(texto).not.toContain('Estante 01');
  });

  it('antepone Pasillo y Estante cuando el dato viene solo con el código', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', {
      ...MOCK_BOOK,
      ubicacionPasillo: 'B-03',
      ubicacionEstante: '07',
    });
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Pasillo B-03');
    expect(texto).toContain('Estante 07');
  });

  it('usa la etiqueta de disponibilidad del catálogo cuando existe', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', {
      ...MOCK_BOOK,
      availableCopies: 0,
      loanedCopies: 0,
      etiquetaDisponibilidad: 'PRESTAMO_EN_SALA',
    });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(badge.textContent).toContain('Solo consulta en sala');
  });

  it('si todos los ejemplares están prestados no dice que no hay ubicación', () => {
    const fixture = TestBed.createComponent(BookCardComponent);
    fixture.componentRef.setInput('book', {
      ...MOCK_BOOK,
      availableCopies: 0,
      loanedCopies: 2,
      totalCopies: 2,
      ubicacionPasillo: null,
      ubicacionEstante: null,
    });
    fixture.detectChanges();

    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Sin ejemplares en estantería');
    expect(texto).not.toContain('Sin ubicación registrada');
  });
});
