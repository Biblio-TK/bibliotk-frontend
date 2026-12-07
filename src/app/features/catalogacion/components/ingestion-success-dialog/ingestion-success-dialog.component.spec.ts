import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { CreatedBookBatchResponseDto } from '../../../../core/api/models/created-book-batch-response-dto';
import { IngestionSuccessDialogComponent } from './ingestion-success-dialog.component';

function crearLote(
  overrides: Partial<CreatedBookBatchResponseDto> = {},
): CreatedBookBatchResponseDto {
  return {
    book: {
      id: 'book-1',
      titulo: 'Arquitectura Limpia',
      autor: 'Robert C. Martin',
      isbn: '9780134494166',
      subtitulo: null,
      editorial: 'Prentice Hall',
      anioPublicacion: 2017,
      edicion: '1ra Edición',
      idioma: 'Español',
      numeroPaginas: 432,
      descripcion: null,
      portadaUrl: '/images/book-placeholder.svg',
      categoria: '600 - Tecnología',
      categoriaId: 7,
      formato: 'FISICO',
      urlRecursoDigital: null,
      costoEstimado: '520.00',
      extraidoDeApi: true,
      registradoPorId: 'bib-1',
      createdAt: '2026-12-07',
      updatedAt: '2026-12-07',
    },
    copies: [
      {
        id: 'copy-1',
        libroId: 'book-1',
        codigoInventario: 'BTK-2026-000101',
        signaturaTopografica: '005.1 MAR.A 2017',
        pasillo: 'Pasillo A',
        estante: 'Estante 2',
        nivelRepisa: 'Nivel 1',
        adquisicion: 'COMPRA',
        fechaAdquisicion: '2026-12-07',
        costoEstimado: '520.00',
        donadorOProveedor: null,
        estado: 'DISPONIBLE',
        observacionesCondicion: null,
        registradoPorId: 'bib-1',
        createdAt: '2026-12-07',
        updatedAt: '2026-12-07',
      },
    ],
    reusedExistingBook: false,
    ...overrides,
  };
}

describe('IngestionSuccessDialogComponent', () => {
  let fixture: ComponentFixture<IngestionSuccessDialogComponent>;

  async function estabilizar(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [IngestionSuccessDialogComponent],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture?.destroy();
  });

  it('muestra título nuevo, código BTK y ubicación cuando reusedExistingBook es false', async () => {
    fixture = TestBed.createComponent(IngestionSuccessDialogComponent);
    fixture.componentRef.setInput('result', crearLote({ reusedExistingBook: false }));
    await estabilizar();

    expect(
      document.body.querySelector('[data-testid="titulo-dialogo-alta"]')?.textContent?.trim(),
    ).toBe('Registro completado');
    expect(
      document.body.querySelector('[data-testid="badge-estado-titulo"]')?.textContent?.trim(),
    ).toBe('Nuevo título registrado');
    expect(
      document.body.querySelector('[data-testid="total-copias-registradas"]')?.textContent?.trim(),
    ).toContain('1 ejemplar registrado');

    const codigos = Array.from(
      document.body.querySelectorAll('[data-testid="codigo-inventario-item"]'),
    ).map((n) => n.textContent?.trim());
    const ubicaciones = Array.from(
      document.body.querySelectorAll('[data-testid="ubicacion-ejemplar-item"]'),
    ).map((n) => n.textContent?.trim());

    expect(codigos).toEqual(['BTK-2026-000101']);
    expect(ubicaciones).toEqual(['Pasillo A · Estante 2 · Nivel 1']);
    expect(document.body.textContent).toContain('Arquitectura Limpia');
    expect(document.body.textContent).toContain('Robert C. Martin');
  });

  it('diferencia título existente y lista múltiples ejemplares con o sin nivelRepisa', async () => {
    const base = crearLote();
    const lote = crearLote({
      reusedExistingBook: true,
      copies: [
        { ...base.copies[0], id: 'c1', codigoInventario: 'BTK-2026-000201' },
        {
          ...base.copies[0],
          id: 'c2',
          codigoInventario: 'BTK-2026-000202',
          pasillo: 'Pasillo B',
          estante: 'Estante 4',
          nivelRepisa: null,
        },
        {
          ...base.copies[0],
          id: 'c3',
          codigoInventario: 'BTK-2026-000203',
          pasillo: 'Pasillo C',
          estante: 'Estante 1',
          nivelRepisa: 'Nivel 3',
        },
      ],
    });

    fixture = TestBed.createComponent(IngestionSuccessDialogComponent);
    fixture.componentRef.setInput('result', lote);
    await estabilizar();

    expect(
      document.body.querySelector('[data-testid="badge-estado-titulo"]')?.textContent?.trim(),
    ).toBe('Ejemplares agregados a título existente');
    expect(
      document.body.querySelector('[data-testid="total-copias-registradas"]')?.textContent?.trim(),
    ).toContain('3 ejemplares registrados');

    const codigos = Array.from(
      document.body.querySelectorAll('[data-testid="codigo-inventario-item"]'),
    ).map((n) => n.textContent?.trim());
    const ubicaciones = Array.from(
      document.body.querySelectorAll('[data-testid="ubicacion-ejemplar-item"]'),
    ).map((n) => n.textContent?.trim());

    expect(codigos).toEqual(['BTK-2026-000201', 'BTK-2026-000202', 'BTK-2026-000203']);
    expect(ubicaciones).toEqual([
      'Pasillo A · Estante 2 · Nivel 1',
      'Pasillo B · Estante 4',
      'Pasillo C · Estante 1 · Nivel 3',
    ]);
  });

  it('copia todos los códigos al portapapeles en un clic y muestra confirmación', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    onTestFinished(() => {
      if (original) {
        Object.defineProperty(navigator, 'clipboard', original);
      } else {
        delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      }
    });

    const base = crearLote();
    const lote = crearLote({
      copies: [
        { ...base.copies[0], id: 'c1', codigoInventario: 'BTK-2026-000301' },
        { ...base.copies[0], id: 'c2', codigoInventario: 'BTK-2026-000302' },
      ],
    });

    fixture = TestBed.createComponent(IngestionSuccessDialogComponent);
    fixture.componentRef.setInput('result', lote);
    await estabilizar();

    const btnCopiar = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="btn-copiar-codigos"]',
    )!;
    expect(btnCopiar.textContent).toContain('Copiar códigos');

    btnCopiar.click();
    await estabilizar();

    expect(writeText).toHaveBeenCalledWith('BTK-2026-000301\nBTK-2026-000302');
    expect(btnCopiar.textContent).toContain('Códigos copiados');
  });

  it('emite closed, registerAnother y goToInventory desde sus botones', async () => {
    fixture = TestBed.createComponent(IngestionSuccessDialogComponent);
    fixture.componentRef.setInput('result', crearLote());
    await estabilizar();

    const onClosed = vi.fn();
    const onAnother = vi.fn();
    const onInventory = vi.fn();
    fixture.componentInstance.closed.subscribe(onClosed);
    fixture.componentInstance.registerAnother.subscribe(onAnother);
    fixture.componentInstance.goToInventory.subscribe(onInventory);

    document.body.querySelector<HTMLButtonElement>('[data-testid="btn-registrar-otro"]')!.click();
    document.body.querySelector<HTMLButtonElement>('[data-testid="btn-ir-inventario"]')!.click();
    document.body.querySelector<HTMLButtonElement>('[data-testid="cerrar-dialogo-alta"]')!.click();

    expect(onAnother).toHaveBeenCalledTimes(1);
    expect(onInventory).toHaveBeenCalledTimes(1);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
