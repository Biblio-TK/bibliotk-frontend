import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { obtenerMisPrestamos_1 as obtenerMisPrestamos } from '../../core/api/fn/prestamos/obtener-mis-prestamos-1';
import { AuthService } from '../../core/auth/auth.service';
import { crearPanel } from '../lector/testing/prestamos.fixture';
import { CatalogoComponent } from './catalogo.component';

interface UsuarioPrueba {
  id: string;
  nombre: string;
  rol: string;
  limiteLibros: number;
  diasPrestamo: number;
}

describe('CatalogoComponent: accesos del lector', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<CatalogoComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function montar(rol: string | null): Promise<void> {
    const usuario: UsuarioPrueba | null = rol
      ? { id: 'u1', nombre: 'Ana', rol, limiteLibros: 5, diasPrestamo: 21 }
      : null;
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) =>
      fn === obtenerMisPrestamos
        ? Promise.resolve(crearPanel({ prestamosActivosCount: 2 }))
        : Promise.resolve({ data: [], meta: { page: 1, limit: 12, totalItems: 0, totalPages: 1 } }),
    );
    TestBed.configureTestingModule({
      imports: [CatalogoComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: { currentUser: signal(usuario), isAuthenticated: signal(!!usuario) },
        },
      ],
    });
    fixture = TestBed.createComponent(CatalogoComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('muestra al lector su conteo real y sus condiciones', async () => {
    await montar('LECTOR');

    expect(el().querySelector('a[href="/lector"]')?.textContent).toContain('2');
    expect(el().textContent).toContain('5 libros simultáneos');
    expect(el().textContent).toContain('21 días naturales');
  });

  it.each([null, 'ADMIN', 'BIBLIOTECARIO'])('no consulta préstamos de lector (%s)', async (rol) => {
    await montar(rol);

    expect(invoke).not.toHaveBeenCalledWith(obtenerMisPrestamos);
    expect(el().textContent).not.toContain('7 días naturales');
  });

  it('ofrece los accesos del lector en móvil', async () => {
    await montar('LECTOR');

    const enlaces = [
      ...el().querySelectorAll('nav[aria-label="Accesos móviles del lector"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/catalogo', '/lector/credencial', '/lector']);
  });

  it('enlaza la guía del estudiante a la credencial', async () => {
    await montar('LECTOR');

    const guia = [...el().querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Guía del Estudiante'),
    );
    expect(guia?.getAttribute('href')).toBe('/lector/credencial');
  });

  it('ordena los resultados al cambiar el selector de ordenamiento', async () => {
    await montar(null);

    const select = el().querySelector<HTMLSelectElement>('#catalogo-sort-select');
    expect(select).not.toBeNull();

    const catalogService = fixture.componentInstance['catalogService'];
    catalogService.books.set([
      {
        id: 'b2',
        titulo: 'Zeta Algoritmos',
        autor: 'Autor B',
        isbn: '9780000000002',
        editorial: 'Ed B',
        anioPublicacion: 2024,
        categoria: 'Software',
        categoriaId: 1,
        formato: 'FISICO',
        portadaUrl: '/assets/images/book-placeholder.webp',
        availableCopies: 1,
        loanedCopies: 0,
        unavailableCopies: 0,
        totalCopies: 1,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
        descripcion: null,
        edicion: null,
        extraidoDeApi: false,
        idioma: 'es',
        numeroPaginas: 200,
        registradoPorId: null,
        subtitulo: null,
        urlRecursoDigital: null,
      },
      {
        id: 'b1',
        titulo: 'Alfa Estructuras',
        autor: 'Autor A',
        isbn: '9780000000001',
        editorial: 'Ed A',
        anioPublicacion: 2019,
        categoria: 'Software',
        categoriaId: 1,
        formato: 'FISICO',
        portadaUrl: '/assets/images/book-placeholder.webp',
        availableCopies: 5,
        loanedCopies: 0,
        unavailableCopies: 0,
        totalCopies: 5,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
        descripcion: null,
        edicion: null,
        extraidoDeApi: false,
        idioma: 'es',
        numeroPaginas: 300,
        registradoPorId: null,
        subtitulo: null,
        urlRecursoDigital: null,
      },
    ]);
    catalogService.totalItems.set(25);
    fixture.detectChanges();

    catalogService.setSortBy('title');
    fixture.detectChanges();
    expect(catalogService.paginatedBooks().map((b) => b.id)).toEqual(['b1', 'b2']);

    catalogService.setSortBy('year');
    fixture.detectChanges();
    expect(catalogService.paginatedBooks().map((b) => b.id)).toEqual(['b2', 'b1']);

    catalogService.setSortBy('availability');
    fixture.detectChanges();
    expect(catalogService.paginatedBooks().map((b) => b.id)).toEqual(['b1', 'b2']);

    // Valida el total real del servidor (25) y las páginas dinámicas (ceil(25/12) = 3)
    expect(el().textContent).toContain('25');
    expect(catalogService.totalPages()).toBe(3);
  });
});
