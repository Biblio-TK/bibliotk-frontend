import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Api } from '../../../../core/api/api';
import { createBookInventoryBatch } from '../../../../core/api/fn/libros/create-book-inventory-batch';
import { getBookLocations } from '../../../../core/api/fn/libros/get-book-locations';
import { lookupBookByIsbn } from '../../../../core/api/fn/libros/lookup-book-by-isbn';
import type { CreateBookInventoryDto } from '../../../../core/api/models/create-book-inventory-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { By } from '@angular/platform-browser';
import { WebcamCoverModalComponent } from '../../components/webcam-cover-modal/webcam-cover-modal.component';
import { BookIngestionPageComponent } from './book-ingestion-page.component';

const DRAFT_STORAGE_KEY = 'bibliotk_alta_material_draft';

const catalogoUbicaciones = {
  pasillos: ['Pasillo A', 'Pasillo B'],
  estantes: ['Estante 1', 'Estante 2'],
  estantesPorPasillo: { 'Pasillo A': ['Estante 1', 'Estante 2'], 'Pasillo B': ['Estante 1'] },
  niveles: ['Nivel 1'],
  ubicaciones: [
    { pasillo: 'Pasillo A', estante: 'Estante 2', nivelRepisa: 'Nivel 1', totalEjemplares: 12 },
    { pasillo: 'Pasillo B', estante: 'Estante 1', nivelRepisa: null, totalEjemplares: 3 },
  ],
};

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
            portadaUrl: '/images/book-placeholder.svg',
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
      if (fn === getBookLocations) {
        return Promise.resolve(catalogoUbicaciones);
      }
      if (fn === lookupBookByIsbn) {
        return Promise.resolve({
          found: true,
          source: 'LOCAL_DB',
          metadata: {
            isbn: '9781449373320',
            titulo: 'Diseño de Sistemas',
            autor: 'Martín Kleppmann',
            subtitulo: null,
            editorial: null,
            anioPublicacion: 2017,
            idioma: 'es',
            numeroPaginas: null,
            descripcion: null,
            portadaUrl: null,
            categoria: null,
            costoEstimado: '680.00',
          },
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
            getRedirectUrlForRole: () => '/bibliotecario',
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

  describe('costo por libro, ubicaciones y código de inventario (#88)', () => {
    const crear = async (): Promise<BookIngestionPageComponent> => {
      fixture = TestBed.createComponent(BookIngestionPageComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    const llenarBase = (comp: BookIngestionPageComponent, extra: Record<string, unknown> = {}) => {
      comp['bookForm'].patchValue({
        titulo: 'Diseño de Sistemas',
        signaturaTopografica: '600 KLE.D 2026',
        pasillo: 'Pasillo A',
        estante: 'Estante 2',
        nivelRepisa: 'Nivel 1',
        ...extra,
      });
      fixture.detectChanges();
    };

    const bodyEnviado = (): CreateBookInventoryDto => {
      const llamada = invoke.mock.calls.find(([fn]) => fn === createBookInventoryBatch);
      return (llamada?.[1] as { body: CreateBookInventoryDto }).body;
    };

    const click = (testId: string): void => {
      el().querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
      fixture.detectChanges();
    };

    it('captura el costo en la Sección 2 y ya no muestra el código de inventario editable', async () => {
      await crear();
      const costo = el().querySelector('#costoEstimado')!;
      expect(costo.closest('form')).not.toBeNull();
      expect(costo.getAttribute('step')).toBe('0.01');
      expect(costo.getAttribute('max')).toBe('50000');
      expect(el().querySelector('#codigoInventario')).toBeNull();
      expect(el().querySelector('[data-testid="aviso-codigo-inventario"]')?.textContent).toContain(
        'BTK-YYYY-XXXXXX',
      );
    });

    it.each([
      [50000.01, 'entre $0.00 y $50,000.00'],
      [-1, 'entre $0.00 y $50,000.00'],
      [450.123, '2 decimales'],
    ])('rechaza el costo %s con error visible y no envía el alta', async (valor, mensaje) => {
      const comp = await crear();
      llenarBase(comp, { costoEstimado: valor });

      expect(el().querySelector('[data-testid="error-costo"]')?.textContent).toContain(mensaje);
      await comp['onSubmit']();
      expect(invoke).not.toHaveBeenCalledWith(createBookInventoryBatch, expect.anything());
    });

    it('envía el costo por libro con centavos y acepta el tope de $50,000', async () => {
      const comp = await crear();
      llenarBase(comp, { costoEstimado: 50000 });
      expect(el().querySelector('[data-testid="error-costo"]')).toBeNull();

      await comp['onSubmit']();
      expect(bodyEnviado()).toEqual(
        expect.objectContaining({
          costoEstimado: '50000.00',
          pasillo: 'Pasillo A',
          estante: 'Estante 2',
          nivelRepisa: 'Nivel 1',
        }),
      );
      expect(bodyEnviado().ubicacionesEjemplares).toBeUndefined();
    });

    it('precarga el costo cuando el ISBN ya existe en el catálogo local', async () => {
      const comp = await crear();
      comp['isbnInput'].set('9781449373320');
      comp['consultarIsbn']();
      await fixture.whenStable();

      expect(comp['bookForm'].get('costoEstimado')?.value).toBe(680);
    });

    it('asigna una ubicación distinta a cada ejemplar y la envía en ubicacionesEjemplares', async () => {
      const comp = await crear();
      llenarBase(comp, { cantidadCopias: 3 });
      expect(el().querySelector('[data-testid="modo-individual"]')).not.toBeNull();

      click('modo-individual');
      expect(el().querySelectorAll('[data-testid="fila-ubicacion"]')).toHaveLength(3);
      expect(el().querySelector('#pasillo')).toBeNull();

      comp['ubicacionesEjemplares']
        .at(1)
        .patchValue({ pasillo: 'Pasillo B', estante: 'Estante 1' });
      comp['ubicacionesEjemplares'].at(2).patchValue({ nivelRepisa: '' });

      await comp['onSubmit']();
      const body = bodyEnviado();
      expect(body.cantidadCopias).toBe(3);
      expect(body.pasillo).toBeUndefined();
      expect(body.ubicacionesEjemplares).toEqual([
        { pasillo: 'Pasillo A', estante: 'Estante 2', nivelRepisa: 'Nivel 1' },
        { pasillo: 'Pasillo B', estante: 'Estante 1', nivelRepisa: 'Nivel 1' },
        { pasillo: 'Pasillo A', estante: 'Estante 2', nivelRepisa: null },
      ]);
    });

    it('sincroniza las filas con la cantidad de copias y copia la ubicación del ejemplar 1', async () => {
      const comp = await crear();
      llenarBase(comp, { cantidadCopias: 2 });
      click('modo-individual');

      comp['bookForm'].patchValue({ cantidadCopias: 4 });
      fixture.detectChanges();
      expect(comp['ubicacionesEjemplares'].length).toBe(4);

      comp['ubicacionesEjemplares'].at(0).patchValue({ pasillo: 'Pasillo Z', estante: 'E9' });
      click('copiar-primera');
      expect(
        comp['ubicacionesEjemplares'].controls.every((f) => f.value.pasillo === 'Pasillo Z'),
      ).toBe(true);

      comp['bookForm'].patchValue({ cantidadCopias: 1 });
      fixture.detectChanges();
      expect(comp['modoUbicacion']()).toBe('MISMA');
      expect(comp['bookForm'].get('pasillo')?.value).toBe('Pasillo Z');
    });

    it('bloquea el envío si falta la ubicación de algún ejemplar', async () => {
      const comp = await crear();
      llenarBase(comp, { cantidadCopias: 2 });
      click('modo-individual');
      comp['ubicacionesEjemplares'].at(1).patchValue({ estante: '' });

      await comp['onSubmit']();
      expect(invoke).not.toHaveBeenCalledWith(createBookInventoryBatch, expect.anything());
    });

    it('sugiere ubicaciones reales y aplica un chip a los campos de ubicación', async () => {
      const comp = await crear();
      expect(invoke).toHaveBeenCalledWith(getBookLocations);

      const opciones = [...el().querySelectorAll('#sugerencias-pasillos option')].map((o) =>
        o.getAttribute('value'),
      );
      expect(opciones).toEqual(['Pasillo A', 'Pasillo B']);

      const chip = el().querySelector<HTMLButtonElement>(
        '[data-testid="chip-ubicacion-frecuente"]',
      )!;
      expect(chip.textContent).toContain('Pasillo A · Estante 2 · Nivel 1');
      chip.click();
      fixture.detectChanges();

      expect(comp['bookForm'].getRawValue()).toEqual(
        expect.objectContaining({
          pasillo: 'Pasillo A',
          estante: 'Estante 2',
          nivelRepisa: 'Nivel 1',
        }),
      );
    });

    it('conserva la última ubicación tras guardar, la ofrece como reciente y permite limpiarla', async () => {
      const comp = await crear();
      llenarBase(comp, { pasillo: 'Pasillo Nuevo', estante: 'Estante 7', nivelRepisa: '' });

      await comp['onSubmit']();
      fixture.detectChanges();

      const raw = comp['bookForm'].getRawValue();
      expect(raw.titulo).toBe('');
      expect(raw).toEqual(
        expect.objectContaining({
          pasillo: 'Pasillo Nuevo',
          estante: 'Estante 7',
          nivelRepisa: '',
        }),
      );
      expect(
        el().querySelector('[data-testid="chip-ubicacion-reciente"]')?.textContent?.trim(),
      ).toBe('Pasillo Nuevo · Estante 7');
      expect(invoke.mock.calls.filter(([fn]) => fn === getBookLocations)).toHaveLength(2);

      click('limpiar-ubicacion');
      expect(comp['bookForm'].getRawValue()).toEqual(
        expect.objectContaining({ pasillo: '', estante: '', nivelRepisa: '' }),
      );
    });
  });

  describe('diálogo de confirmación y etiquetas en español (#98)', () => {
    const crear = async (embedded = false): Promise<BookIngestionPageComponent> => {
      fixture = TestBed.createComponent(BookIngestionPageComponent);
      fixture.componentRef.setInput('embedded', embedded);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    const llenarMinimo = (comp: BookIngestionPageComponent): void => {
      comp['bookForm'].patchValue({
        titulo: 'Diseño de Sistemas',
        signaturaTopografica: '600 KLE.D 2026',
        pasillo: 'Pasillo A',
        estante: 'Estante 2',
        nivelRepisa: 'Nivel 1',
      });
      fixture.detectChanges();
    };

    it('abre el diálogo persistente tras guardar sin mostrar banner temporal ni "SUCCESS"', async () => {
      const comp = await crear(false);
      llenarMinimo(comp);

      await comp['onSubmit']();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();

      const tituloDialogo = document.body.querySelector('[data-testid="titulo-dialogo-alta"]');
      expect(tituloDialogo?.textContent?.trim()).toBe('Registro completado');
      expect(
        document.body.querySelector('[data-testid="codigo-inventario-item"]')?.textContent?.trim(),
      ).toBe('INV-2026-1234');
      expect(
        document.body.querySelector('[data-testid="ubicacion-ejemplar-item"]')?.textContent?.trim(),
      ).toBe('Pasillo A · Estante 2 · Nivel 1');
      expect(el().querySelector('[data-testid="toast-banner"]')).toBeNull();
      expect(document.body.textContent).not.toContain('SUCCESS');

      document.body.querySelector<HTMLButtonElement>('[data-testid="btn-registrar-otro"]')!.click();
      fixture.detectChanges();

      expect(document.body.querySelector('[data-testid="titulo-dialogo-alta"]')).toBeNull();
      expect(comp['bookForm'].get('titulo')?.value).toBe('');
    });

    it('navega al inventario desde el diálogo según el modo embedded o standalone', async () => {
      const router = TestBed.inject(Router);
      const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      const compStandalone = await crear(false);
      llenarMinimo(compStandalone);
      await compStandalone['onSubmit']();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();

      document.body.querySelector<HTMLButtonElement>('[data-testid="btn-ir-inventario"]')!.click();
      fixture.detectChanges();

      expect(navegar).toHaveBeenCalledWith(['/bibliotecario']);
      fixture.destroy();

      const compEmbedded = await crear(true);
      const emitReturn = vi.fn();
      compEmbedded.returnToInventory.subscribe(emitReturn);
      llenarMinimo(compEmbedded);
      await compEmbedded['onSubmit']();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();

      document.body.querySelector<HTMLButtonElement>('[data-testid="btn-ir-inventario"]')!.click();
      fixture.detectChanges();

      expect(emitReturn).toHaveBeenCalledTimes(1);
    });

    it('muestra etiquetas en español ("Aviso", "Error", "Éxito") en los banners de notificación', async () => {
      const comp = await crear(false);

      comp['showToast']('info', 'Mensaje informativo');
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="toast-etiqueta"]')?.textContent?.trim()).toBe(
        'Aviso',
      );

      comp['showToast']('error', 'Mensaje de error');
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="toast-etiqueta"]')?.textContent?.trim()).toBe(
        'Error',
      );

      comp['showToast']('success', 'Operación correcta');
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="toast-etiqueta"]')?.textContent?.trim()).toBe(
        'Éxito',
      );
      expect(el().querySelector('[data-testid="toast-banner"]')?.textContent).not.toContain(
        'SUCCESS',
      );
    });
  });

  describe('vista previa de portada externa y respaldo ante error (#121)', () => {
    const urlPortadaExterna =
      'https://covers.openlibrary.org/b/isbn/9781449373320-L.jpg?default=false';

    const crearConPortada = async (
      portadaUrl: string | null = urlPortadaExterna,
    ): Promise<BookIngestionPageComponent> => {
      invoke.mockImplementation((fn: unknown) => {
        if (fn === lookupBookByIsbn) {
          return Promise.resolve({
            found: true,
            source: 'OPEN_LIBRARY',
            metadata: {
              isbn: '9781449373320',
              titulo: 'Diseño de Sistemas',
              autor: 'Martín Kleppmann',
              subtitulo: null,
              editorial: null,
              anioPublicacion: 2017,
              idioma: 'es',
              numeroPaginas: null,
              descripcion: null,
              portadaUrl,
              categoria: null,
              costoEstimado: null,
            },
          });
        }
        if (fn === createBookInventoryBatch) {
          return Promise.resolve({
            book: {
              id: 'book-new-1',
              titulo: 'Diseño de Sistemas',
              autor: 'Martín Kleppmann',
              isbn: '9781449373320',
              editorial: null,
              anioPublicacion: 2017,
              categoria: '600 - Technology & Applied Sciences (Engineering, Software)',
              categoriaId: 7,
              formato: 'FISICO',
              portadaUrl: '/images/book-placeholder.svg',
              urlRecursoDigital: null,
              extraidoDeApi: true,
              registradoPorId: 'bib-1',
              createdAt: '2026-12-08',
              updatedAt: '2026-12-08',
            },
            copies: [],
            reusedExistingBook: false,
          });
        }
        if (fn === getBookLocations) {
          return Promise.resolve(catalogoUbicaciones);
        }
        return Promise.resolve({
          data: [],
          meta: { page: 1, limit: 12, totalItems: 0, totalPages: 1 },
        });
      });

      fixture = TestBed.createComponent(BookIngestionPageComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    const llenarRequeridos = (comp: BookIngestionPageComponent): void => {
      comp['bookForm'].patchValue({
        titulo: 'Diseño de Sistemas',
        signaturaTopografica: '600 KLE.D 2026',
        pasillo: 'Pasillo A',
        estante: 'Estante 2',
      });
      fixture.detectChanges();
    };

    it('incluye referrerpolicy="no-referrer" y conserva una portada externa válida al enviar', async () => {
      const comp = await crearConPortada();
      comp['isbnInput'].set('9781449373320');
      comp['consultarIsbn']();
      await fixture.whenStable();
      fixture.detectChanges();

      const img = el().querySelector<HTMLImageElement>('img[alt="Portada del libro"]')!;
      expect(img).not.toBeNull();
      expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(img.getAttribute('src')).toBe(urlPortadaExterna);

      Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 220 });
      img.dispatchEvent(new Event('load'));
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="cover-preview-error-notice"]')).toBeNull();
      expect(img.getAttribute('src')).toBe(urlPortadaExterna);

      llenarRequeridos(comp);
      await comp['onSubmit']();

      const llamada = invoke.mock.calls.find(([fn]) => fn === createBookInventoryBatch);
      const body = (llamada?.[1] as { body: CreateBookInventoryDto }).body;
      expect(body.portadaUrl).toBe(urlPortadaExterna);
    });

    it('muestra placeholder y aviso ante error de carga, y omite la URL rota en envío y borrador', async () => {
      const comp = await crearConPortada();
      comp['isbnInput'].set('9781449373320');
      comp['consultarIsbn']();
      await fixture.whenStable();
      fixture.detectChanges();

      const img = el().querySelector<HTMLImageElement>('img[alt="Portada del libro"]')!;
      img.dispatchEvent(new Event('error'));
      fixture.detectChanges();

      expect(img.getAttribute('src')).toBe('/images/book-placeholder.svg');
      expect(
        el().querySelector('[data-testid="cover-preview-error-notice"]')?.textContent?.trim(),
      ).toBe('No se pudo cargar la portada del proveedor; puedes subir o capturar una.');

      comp['saveDraft']();
      const draft = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) ?? '{}') as {
        libro?: { portadaUrl?: string };
      };
      expect(draft.libro?.portadaUrl).toBe('');

      llenarRequeridos(comp);
      await comp['onSubmit']();

      const llamada = invoke.mock.calls.find(([fn]) => fn === createBookInventoryBatch);
      const body = (llamada?.[1] as { body: CreateBookInventoryDto }).body;
      expect(body.portadaUrl).toBeNull();
    });

    it('detecta una imagen 1x1 en load como portada fallida y aplica placeholder', async () => {
      const comp = await crearConPortada();
      comp['isbnInput'].set('9781449373320');
      comp['consultarIsbn']();
      await fixture.whenStable();
      fixture.detectChanges();

      const img = el().querySelector<HTMLImageElement>('img[alt="Portada del libro"]')!;
      Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1 });
      img.dispatchEvent(new Event('load'));
      fixture.detectChanges();

      expect(img.getAttribute('src')).toBe('/images/book-placeholder.svg');
      expect(
        el().querySelector('[data-testid="cover-preview-error-notice"]')?.textContent?.trim(),
      ).toBe('No se pudo cargar la portada del proveedor; puedes subir o capturar una.');

      llenarRequeridos(comp);
      await comp['onSubmit']();

      const llamada = invoke.mock.calls.find(([fn]) => fn === createBookInventoryBatch);
      const body = (llamada?.[1] as { body: CreateBookInventoryDto }).body;
      expect(body.portadaUrl).toBeNull();
    });
  });
});
