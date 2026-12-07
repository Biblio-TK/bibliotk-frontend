import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { getBookCopiesAdmin } from '../../../../core/api/fn/libros/get-book-copies-admin';
import { getBookLocations } from '../../../../core/api/fn/libros/get-book-locations';
import { getBooksInventory } from '../../../../core/api/fn/libros/get-books-inventory';
import { updateBookCopyStatus } from '../../../../core/api/fn/libros/update-book-copy-status';
import { MfaCanceladoError } from '../../../../core/services/api-error.util';
import { EjemplaresSedesComponent } from './ejemplares-sedes.component';

describe('EjemplaresSedesComponent', () => {
  let fixture: ComponentFixture<EjemplaresSedesComponent>;
  const invoke = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const librosMock = [
    {
      id: 'book-1',
      titulo: 'Clean Architecture',
      autor: 'Robert C. Martin',
      isbn: '9780134494166',
      formato: 'FISICO',
    },
    {
      id: 'book-2',
      titulo: 'Patrones de Diseño',
      autor: 'Erich Gamma',
      isbn: '9780201633610',
      formato: 'FISICO',
    },
    {
      id: 'book-sin-copias',
      titulo: 'Título sin ejemplares',
      autor: 'Anónimo',
      isbn: null,
      formato: 'FISICO',
      totalCopies: 0,
    },
  ];

  const copiasPorLibro: Record<string, unknown[]> = {
    'book-1': [
      {
        id: 'copy-1',
        libroId: 'book-1',
        codigoInventario: 'BTK-2026-0001',
        signaturaTopografica: 'QA76.76 M37',
        pasillo: 'Pasillo A',
        estante: 'Estante 1',
        nivelRepisa: 'Nivel 1',
        estado: 'DISPONIBLE',
        observacionesCondicion: null,
      },
      {
        id: 'copy-2',
        libroId: 'book-1',
        codigoInventario: 'BTK-2026-0002',
        signaturaTopografica: 'QA76.76 M37',
        pasillo: 'Pasillo A',
        estante: 'Estante 2',
        nivelRepisa: 'Nivel 2',
        estado: 'PRESTADO',
        observacionesCondicion: null,
      },
    ],
    'book-2': [
      {
        id: 'copy-3',
        libroId: 'book-2',
        codigoInventario: 'BTK-2026-0099',
        signaturaTopografica: 'QA76.64 G36',
        pasillo: 'Pasillo B',
        estante: 'Estante 1',
        nivelRepisa: null,
        estado: 'EN_REPARACION',
        observacionesCondicion: 'Lomo suelto',
      },
      {
        id: 'copy-4',
        libroId: 'book-2',
        codigoInventario: 'BTK-2026-0100',
        signaturaTopografica: 'QA76.64 G36',
        pasillo: 'Pasillo B',
        estante: 'Estante 3',
        nivelRepisa: 'Nivel 1',
        estado: 'BAJA',
        observacionesCondicion: 'Humedad severa',
      },
    ],
  };

  beforeEach(async () => {
    invoke.mockReset();
    invoke.mockImplementation(
      (fn: unknown, params?: { id?: string; body?: Record<string, unknown> }) => {
        if (fn === getBooksInventory) {
          return Promise.resolve({
            data: librosMock,
            meta: { page: 1, limit: 100, totalItems: 2, totalPages: 1 },
          });
        }
        if (fn === getBookLocations) {
          return Promise.resolve({
            pasillos: ['Pasillo A', 'Pasillo B', 'Pasillo C'],
            estantes: ['Estante 1', 'Estante 2', 'Estante 3', 'Estante 9'],
            estantesPorPasillo: {
              'Pasillo A': ['Estante 1', 'Estante 2'],
              'Pasillo B': ['Estante 1', 'Estante 3'],
              'Pasillo C': ['Estante 9'],
            },
            niveles: ['Nivel 1', 'Nivel 2'],
            ubicaciones: [
              { pasillo: 'Pasillo C', estante: 'Estante 9', nivelRepisa: null, totalEjemplares: 1 },
            ],
          });
        }
        if (fn === getBookCopiesAdmin) {
          const id = params?.id ?? '';
          const book = librosMock.find((b) => b.id === id);
          return Promise.resolve({
            book,
            copies: copiasPorLibro[id] ?? [],
          });
        }
        if (fn === updateBookCopyStatus) {
          return Promise.resolve({
            id: params?.id,
            ...params?.body,
          });
        }
        return Promise.resolve({});
      },
    );

    await TestBed.configureTestingModule({
      imports: [EjemplaresSedesComponent],
      providers: [MessageService, { provide: Api, useValue: { invoke } }],
    }).compileComponents();

    fixture = TestBed.createComponent(EjemplaresSedesComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('arma los filtros con GET /libros/ubicaciones y no consulta títulos sin ejemplares', () => {
    expect(invoke.mock.calls.filter(([fn]) => fn === getBookLocations)).toHaveLength(1);
    const consultados = invoke.mock.calls
      .filter(([fn]) => fn === getBookCopiesAdmin)
      .map(([, params]) => (params as { id: string }).id);
    expect(consultados).toEqual(['book-1', 'book-2']);

    const opciones = (etiqueta: string): string[] =>
      [...el().querySelectorAll(`select[aria-label="${etiqueta}"] option`)].map(
        (o) => (o as HTMLOptionElement).value,
      );
    expect(opciones('Filtrar por pasillo')).toEqual([
      'TODOS',
      'Pasillo A',
      'Pasillo B',
      'Pasillo C',
    ]);

    const selectPasillo = el().querySelector<HTMLSelectElement>(
      'select[aria-label="Filtrar por pasillo"]',
    )!;
    selectPasillo.value = 'Pasillo C';
    selectPasillo.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(opciones('Filtrar por estante')).toEqual(['TODOS', 'Estante 9']);
  });

  it('carga el desglose global de ejemplares y calcula métricas reales por estado', () => {
    const filas = el().querySelectorAll('[data-testid="fila-ejemplar-sede"]');
    expect(filas).toHaveLength(4);

    expect(el().querySelector('[data-testid="metrica-total-ejemplares"]')?.textContent).toContain(
      '4',
    );
    expect(el().querySelector('[data-testid="metrica-disponibles"]')?.textContent).toContain('1');
    expect(el().querySelector('[data-testid="metrica-prestamo"]')?.textContent).toContain('1');
    expect(el().querySelector('[data-testid="metrica-reparacion-baja"]')?.textContent).toContain(
      '2',
    );
  });

  it('filtra por pasillo, estante, nivel, estado y busca por código BTK, título o signatura', () => {
    const selectPasillo = el().querySelector<HTMLSelectElement>(
      'select[aria-label="Filtrar por pasillo"]',
    )!;
    const selectEstante = el().querySelector<HTMLSelectElement>(
      'select[aria-label="Filtrar por estante"]',
    )!;
    const selectNivel = el().querySelector<HTMLSelectElement>(
      'select[aria-label="Filtrar por nivel"]',
    )!;
    const selectEstado = el().querySelector<HTMLSelectElement>(
      'select[aria-label="Filtrar por estado"]',
    )!;
    const inputBusqueda = el().querySelector<HTMLInputElement>('#sedes-busqueda')!;

    selectPasillo.value = 'Pasillo B';
    selectPasillo.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(2);

    selectEstante.value = 'Estante 1';
    selectEstante.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(1);
    expect(el().textContent).toContain('BTK-2026-0099');

    selectEstante.value = 'TODOS';
    selectEstante.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    selectNivel.value = 'Nivel 1';
    selectNivel.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(1);
    expect(el().textContent).toContain('BTK-2026-0100');

    const btnLimpiar = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Limpiar filtros'),
    );
    btnLimpiar?.click();
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(4);

    selectEstado.value = 'PRESTADO';
    selectEstado.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(1);
    expect(el().textContent).toContain('BTK-2026-0002');

    selectEstado.value = 'TODOS';
    selectEstado.dispatchEvent(new Event('change'));
    inputBusqueda.value = 'QA76.64';
    inputBusqueda.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(2);

    inputBusqueda.value = 'BTK-2026-0001';
    inputBusqueda.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="fila-ejemplar-sede"]')).toHaveLength(1);
    expect(el().textContent).toContain('Clean Architecture');
  });

  it('cambia la agrupación entre pasillo, estante y lista plana', () => {
    expect(el().querySelectorAll('[data-testid="grupo-ubicacion"]')).toHaveLength(2);

    const btnEstante = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Por estante'),
    );
    btnEstante?.click();
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="grupo-ubicacion"]')).toHaveLength(4);

    const btnPlana = Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Lista plana'),
    );
    btnPlana?.click();
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="grupo-ubicacion"]')).toHaveLength(1);
  });

  it('abre la edición directa de un ejemplar, valida observación para baja y guarda vía PATCH', async () => {
    const actualizadoSpy = vi.fn();
    fixture.componentInstance.ejemplarActualizado.subscribe(actualizadoSpy);

    const primeraFila = el().querySelector('[data-testid="fila-ejemplar-sede"]')!;
    const btnEditar = Array.from(primeraFila.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Editar'),
    );
    btnEditar?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const selectEstado = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Estado físico"]',
    )!;
    selectEstado.value = 'BAJA';
    selectEstado.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const form = selectEstado.closest('form')!;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(document.body.textContent).toContain('requieren una observación');
    expect(invoke).not.toHaveBeenCalledWith(updateBookCopyStatus, expect.anything());

    const inputPasillo = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Pasillo"]',
    )!;
    const textareaObs = document.body.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Observaciones de condición"]',
    )!;
    inputPasillo.value = 'Pasillo C';
    inputPasillo.dispatchEvent(new Event('input'));
    textareaObs.value = 'Páginas desprendidas';
    textareaObs.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    form.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(updateBookCopyStatus, {
      id: 'copy-1',
      body: expect.objectContaining({
        estado: 'BAJA',
        pasillo: 'Pasillo C',
        observacionesCondicion: 'Páginas desprendidas',
      }),
    });
    expect(actualizadoSpy).toHaveBeenCalledTimes(1);
    expect(el().textContent).toContain('Pasillo C');

    const mensajes = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(mensajes, 'add');
    invoke.mockRejectedValueOnce(new MfaCanceladoError());

    const filaActualizada = el().querySelector('[data-testid="fila-ejemplar-sede"]')!;
    Array.from(filaActualizada.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Editar'))
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const form2 = document.body.querySelector<HTMLFormElement>('form')!;
    form2.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(addSpy).not.toHaveBeenCalled();
  });
});
