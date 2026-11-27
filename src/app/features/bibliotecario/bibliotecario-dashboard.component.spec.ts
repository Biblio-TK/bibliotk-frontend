import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { AuthService } from '../../core/auth/auth.service';
import { BibliotecarioDashboardComponent } from './bibliotecario-dashboard.component';

describe('BibliotecarioDashboardComponent: paginación y métricas reales', () => {
  let fixture: ComponentFixture<BibliotecarioDashboardComponent>;
  const invoke = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    invoke.mockReset();
    invoke.mockResolvedValue({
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
});
