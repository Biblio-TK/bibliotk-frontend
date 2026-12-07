import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../../../../core/api/api';
import { createBookInventoryBatch } from '../../../../core/api/fn/libros/create-book-inventory-batch';
import { AuthService } from '../../../../core/auth/auth.service';
import { By } from '@angular/platform-browser';
import { WebcamCoverModalComponent } from '../../components/webcam-cover-modal/webcam-cover-modal.component';
import { BookIngestionPageComponent } from './book-ingestion-page.component';

const DRAFT_STORAGE_KEY = 'bibliotk_alta_material_draft';

describe('BookIngestionPageComponent (solo formato FISICO)', () => {
  let fixture: ComponentFixture<BookIngestionPageComponent>;
  const invoke = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    });
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === createBookInventoryBatch) {
        return Promise.resolve({
          book: {
            id: 'book-new-1',
            titulo: 'Diseño de Sistemas',
            autor: 'Martín Kleppmann',
            isbn: '9781449373320',
            editorial: 'O’Reilly',
            anioPublicacion: 2017,
            categoria: '600 - Technology & Applied Sciences (Engineering, Software)',
            categoriaId: 7,
            formato: 'FISICO',
            portadaUrl: '/assets/images/book-placeholder.webp',
            urlRecursoDigital: null,
            extraidoDeApi: false,
            registradoPorId: 'bib-1',
            createdAt: '2026-12-03',
            updatedAt: '2026-12-03',
          },
          copies: [
            {
              id: 'copy-new-1',
              libroId: 'book-new-1',
              codigoInventario: 'INV-2026-1234',
              signaturaTopografica: '600 KLE.D 2026',
              pasillo: 'Pasillo A',
              estante: 'Estante 2',
              nivelRepisa: 'Nivel 1',
              adquisicion: 'COMPRA',
              fechaAdquisicion: '2026-12-03',
              costoEstimado: '500',
              donadorOProveedor: null,
              estado: 'DISPONIBLE',
              observacionesCondicion: null,
              registradoPorId: 'bib-1',
              createdAt: '2026-12-03',
              updatedAt: '2026-12-03',
            },
          ],
          reusedExistingBook: false,
        });
      }
      return Promise.resolve({
        data: [],
        meta: { page: 1, limit: 12, totalItems: 0, totalPages: 1 },
      });
    });

    await TestBed.configureTestingModule({
      imports: [BookIngestionPageComponent],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              id: 'bib-1',
              nombre: 'Laura Méndez',
              rol: 'BIBLIOTECARIO',
            }),
            isAuthenticated: signal(true),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    vi.unstubAllGlobals();
    fixture?.destroy();
  });

  it('no renderiza opción ni campo DIGITAL en el alta de material', () => {
    fixture = TestBed.createComponent(BookIngestionPageComponent);
    fixture.detectChanges();

    expect(el().querySelector('#urlRecursoDigital')).toBeNull();
    const botones = [...el().querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(botones.some((texto) => texto?.includes('DIGITAL'))).toBe(false);
    expect(el().textContent).toContain('Define cuántos ejemplares se generarán.');
    expect(el().textContent?.toLowerCase()).not.toContain('digital');
    expect(el().textContent).toContain('FÍSICO');
  });

  it('envía siempre formato FISICO y urlRecursoDigital null incluso con borrador previo DIGITAL', async () => {
    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        isbnInput: '9781449373320',
        isManualMode: true,
        libro: {
          titulo: 'Diseño de Sistemas',
          formato: 'DIGITAL',
          urlRecursoDigital: 'https://ejemplo.local/recurso.pdf',
        },
        ejemplar: {
          codigoInventario: 'INV-2026-1234',
          signaturaTopografica: '600 KLE.D 2026',
          pasillo: 'Pasillo A',
          estante: 'Estante 2',
        },
      }),
    );

    fixture = TestBed.createComponent(BookIngestionPageComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp['bookForm'].get('formato')?.value).toBe('FISICO');
    expect(el().querySelector('#urlRecursoDigital')).toBeNull();

    await comp['onSubmit']();

    expect(invoke).toHaveBeenCalledWith(createBookInventoryBatch, {
      body: expect.objectContaining({
        titulo: 'Diseño de Sistemas',
        formato: 'FISICO',
        urlRecursoDigital: null,
      }),
    });
  });

  it.each([
    ['Foto WebCam', 'WEBCAM'],
    ['Cargar Imagen', 'URL'],
  ])('«%s» abre el modal de portada en modo %s', (texto, modo) => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => new Promise<never>(() => undefined) },
    });
    onTestFinished(() => {
      if (original) {
        Object.defineProperty(navigator, 'mediaDevices', original);
      } else {
        delete (navigator as unknown as Record<string, unknown>)['mediaDevices'];
      }
    });
    fixture = TestBed.createComponent(BookIngestionPageComponent);
    fixture.detectChanges();

    [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === texto)!.click();
    fixture.detectChanges();

    const modal = fixture.debugElement.query(By.directive(WebcamCoverModalComponent));
    expect((modal.componentInstance as WebcamCoverModalComponent).initialMode()).toBe(modo);
  });
});
