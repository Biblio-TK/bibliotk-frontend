import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { mfaEstado } from '../../core/api/fn/auth-mfa/mfa-estado';
import { obtenerDetalleLibroCatalogo } from '../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { getBookCopiesAdmin } from '../../core/api/fn/libros/get-book-copies-admin';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { updateBookCopyStatus } from '../../core/api/fn/libros/update-book-copy-status';
import { listarConfiguracionMultas } from '../../core/api/fn/multas/listar-configuracion-multas';
import { AuthService } from '../../core/auth/auth.service';
import { BibliotecarioDashboardComponent } from './bibliotecario-dashboard.component';

describe('BibliotecarioDashboardComponent: paginación y métricas reales', () => {
  let fixture: ComponentFixture<BibliotecarioDashboardComponent>;
  const invoke = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const inventarioResponse = {
    data: [
      {
        id: 'book-1',
        titulo: 'Clean Architecture',
        autor: 'Robert C. Martin',
        isbn: '9780134494166',
        editorial: 'Prentice Hall',
        anioPublicacion: 2017,
        categoria: 'Arquitectura',
        categoriaId: 1,
        formato: 'FISICO',
        portadaUrl: '/assets/images/book-placeholder.webp',
        availableCopies: 3,
        loanedCopies: 1,
        unavailableCopies: 0,
        totalCopies: 4,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
        descripcion: null,
        edicion: null,
        extraidoDeApi: false,
        idioma: 'es',
        numeroPaginas: 400,
        registradoPorId: null,
        subtitulo: null,
        urlRecursoDigital: null,
      },
    ],
    meta: { page: 1, limit: 12, totalItems: 26, totalPages: 3 },
  };

  let ejemplaresMock = [
    {
      id: 'copy-1',
      codigoInventario: 'BTK-2026-0001',
      estado: 'DISPONIBLE',
      pasillo: 'Pasillo A',
      estante: 'Estante 1',
      nivelRepisa: 'Nivel 2',
    },
  ];

  beforeEach(async () => {
    ejemplaresMock = [
      {
        id: 'copy-1',
        codigoInventario: 'BTK-2026-0001',
        estado: 'DISPONIBLE',
        pasillo: 'Pasillo A',
        estante: 'Estante 1',
        nivelRepisa: 'Nivel 2',
      },
    ];
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === obtenerDetalleLibroCatalogo) {
        return Promise.resolve({ ejemplares: ejemplaresMock });
      }
      if (fn === getBookCopiesAdmin) {
        return Promise.resolve({ book: inventarioResponse.data[0], copies: ejemplaresMock });
      }
      if (fn === updateBookCopyStatus) {
        return Promise.resolve({ id: ejemplaresMock[0]?.id ?? 'copy-1' });
      }
      if (fn === mfaEstado) {
        return Promise.resolve({
          habilitado: false,
          obligatorio: false,
          aplicaARol: true,
          fechaActivacion: null,
          codigosRespaldoRestantes: 0,
        });
      }
      if (fn === listarConfiguracionMultas) {
        return Promise.resolve([]);
      }
      return Promise.resolve(inventarioResponse);
    });

    await TestBed.configureTestingModule({
      imports: [BibliotecarioDashboardComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              id: 'bib-1',
              nombre: 'Laura Méndez',
              rol: 'BIBLIOTECARIO',
              carreraOArea: 'Mostrador Central',
            }),
            isAuthenticated: signal(true),
            logout: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BibliotecarioDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('muestra paginador dinámico basado en totalPages reales sin métricas estáticas falsas', () => {
    const paginator = el().querySelector('[aria-label="Paginación inventario"]');
    expect(paginator).not.toBeNull();

    const pageButtons = [...(paginator?.querySelectorAll('button') ?? [])].map((b) =>
      b.textContent?.trim(),
    );
    expect(pageButtons).toContain('1');
    expect(pageButtons).toContain('2');
    expect(pageButtons).toContain('3');

    const text = el().textContent ?? '';
    expect(text).not.toContain('+18 este mes');
    expect(text).not.toContain('38 por vencer hoy');
    expect(text).not.toContain('3 en estado crítico');
    expect(text).not.toContain('En Línea (3001)');
    expect(text).not.toContain('Lic. Roberto Méndez');
  });

  it('autoselecciona el único ejemplar y precarga su estado y ubicación sin NG01352', async () => {
    const comp = fixture.componentInstance;
    const libro = comp['catalogService'].books()[0];

    await comp['openStatusModal'](libro);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp['selectedCopyId']()).toBe('copy-1');
    expect(comp['updateStatusForm'].getRawValue()).toEqual(
      expect.objectContaining({
        estado: 'DISPONIBLE',
        pasillo: 'Pasillo A',
        estante: 'Estante 1',
        nivelRepisa: 'Nivel 2',
      }),
    );

    const select = document.body.querySelector<HTMLSelectElement>('#selectedCopy');
    expect(select).not.toBeNull();
    expect(select?.value).toBe('copy-1');
  });

  it('permite seleccionar entre múltiples ejemplares y guardar cambios vía PATCH', async () => {
    ejemplaresMock = [
      {
        id: 'copy-1',
        codigoInventario: 'BTK-2026-0001',
        estado: 'DISPONIBLE',
        pasillo: 'Pasillo A',
        estante: 'Estante 1',
        nivelRepisa: 'Nivel 1',
      },
      {
        id: 'copy-2',
        codigoInventario: 'BTK-2026-0002',
        estado: 'SOLO_SALA',
        pasillo: 'Pasillo B',
        estante: 'Estante 4',
        nivelRepisa: 'Nivel 3',
      },
    ];

    const comp = fixture.componentInstance;
    const libro = comp['catalogService'].books()[0];

    await comp['openStatusModal'](libro);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const select = document.body.querySelector<HTMLSelectElement>('#selectedCopy');
    expect(select).not.toBeNull();
    select!.value = 'copy-2';
    select!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(comp['selectedCopyId']()).toBe('copy-2');
    expect(comp['updateStatusForm'].getRawValue()).toEqual(
      expect.objectContaining({
        estado: 'SOLO_SALA',
        pasillo: 'Pasillo B',
        estante: 'Estante 4',
        nivelRepisa: 'Nivel 3',
      }),
    );

    comp['updateStatusForm'].patchValue({
      estado: 'EN_REPARACION',
      observacionesCondicion: 'Lomo despegado',
    });

    const llamadasPrevias = invoke.mock.calls.length;
    await comp['submitStatusUpdate']();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(updateBookCopyStatus, {
      id: 'copy-2',
      body: {
        estado: 'EN_REPARACION',
        pasillo: 'Pasillo B',
        estante: 'Estante 4',
        nivelRepisa: 'Nivel 3',
        observacionesCondicion: 'Lomo despegado',
      },
    });
    expect(comp['showStatusDialog']()).toBe(false);
    expect(invoke.mock.calls.slice(llamadasPrevias).map(([fn]) => fn)).toContain(getBooksInventory);
  });

  it('muestra MfaSeguridadCardComponent en la sección CONFIG y consulta GET /auth/mfa/estado', async () => {
    const comp = fixture.componentInstance;
    comp['activeSection'].set('CONFIG');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(mfaEstado);
    expect(el().querySelector('app-mfa-seguridad-card')).not.toBeNull();
    expect(el().textContent).toContain('Autenticación en dos pasos (MFA)');
  });

  it('muestra la vista global real en la sección SEDES reemplazando el placeholder estático', async () => {
    const comp = fixture.componentInstance;
    comp['activeSection'].set('SEDES');
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    expect(el().querySelector('app-ejemplares-sedes')).not.toBeNull();
    expect(invoke).toHaveBeenCalledWith(getBookCopiesAdmin, { id: 'book-1' });
    expect(el().textContent).toContain('BTK-2026-0001');
    expect(el().textContent).not.toContain('Campus Norte');
  });
});
