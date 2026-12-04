import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject } from 'rxjs';
import { Api } from '../../../../core/api/api';
import { obtenerDetalleLibroCatalogo } from '../../../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { obtenerRecomendacionesPorLibro } from '../../../../core/api/fn/catalogo/obtener-recomendaciones-por-libro';
import { AuthService } from '../../../../core/auth/auth.service';
import { crearFicha, crearTarjeta } from '../../testing/catalogo.fixture';
import { BookDetailPageComponent } from './book-detail-page.component';

describe('BookDetailPageComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<BookDetailPageComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const llamadas = (fn: unknown) => invoke.mock.calls.filter(([f]) => f === fn);

  async function estabilizar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  async function montar(
    opciones: { detalle?: () => Promise<unknown>; embebido?: boolean } = {},
  ): Promise<void> {
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === obtenerDetalleLibroCatalogo) {
        return opciones.detalle ? opciones.detalle() : Promise.resolve(crearFicha());
      }
      if (fn === obtenerRecomendacionesPorLibro) {
        return Promise.resolve([
          {
            ...crearTarjeta({ id: 'l2', titulo: 'Refactoring' }),
            motivoRecomendacion: 'MISMA_CATEGORIA',
          },
        ]);
      }
      return Promise.reject(new Error('inesperado'));
    });

    TestBed.configureTestingModule({
      imports: [BookDetailPageComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(null),
            isAuthenticated: signal(false),
            getRedirectUrlForRole: () => '/lector',
            logout: vi.fn(),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: new BehaviorSubject(convertToParamMap({ id: 'l1' })),
            queryParamMap: new BehaviorSubject(convertToParamMap({})),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(BookDetailPageComponent);
    if (opciones.embebido) {
      fixture.componentRef.setInput('embedded', true);
      fixture.componentRef.setInput('bookId', 'l1');
    }
    await estabilizar();
  }

  it('carga la ficha pública y la muestra al visitante con el encabezado público', async () => {
    await montar();

    expect(llamadas(obtenerDetalleLibroCatalogo)[0][1]).toEqual({ id: 'l1' });
    expect(el().querySelector('app-site-navbar')).not.toBeNull();
    expect(el().querySelector('h1')?.textContent).toContain('Design Patterns');
    expect(el().textContent).toContain('Erich Gamma');
    expect(el().textContent).toContain('2 de 3 ejemplares disponibles');
    expect(el().textContent).not.toContain('Inicia sesión para');
  });

  it('lista cada ejemplar con su ubicación y estado', async () => {
    await montar();

    const filas = [...el().querySelectorAll('[data-ejemplar]')].map(
      (fila) => fila.textContent ?? '',
    );
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('BTK-2026-001');
    expect(filas[0]).toContain('A-02');
    expect(filas[0]).toContain('04');
    expect(filas[0]).toContain('Repisa 3');
    expect(filas[0]).toContain('005.1 GAM');
    expect(filas[0]).toContain('Disponible');
    expect(filas[1]).toContain('Prestado');
  });

  it('no inventa ubicación cuando no hay ejemplares', async () => {
    await montar({
      detalle: () => Promise.resolve(crearFicha({ ejemplares: [], ubicacionesDisponibles: [] })),
    });

    const texto = el().textContent ?? '';
    expect(texto).toContain('Sin ubicación registrada');
    expect(texto).not.toContain('Pasillo A-01');
    expect(texto).not.toContain('Estante 01');
    expect(texto).not.toContain('000.0 LIB');
  });

  it('muestra "También te puede interesar" con su motivo', async () => {
    await montar();

    expect(llamadas(obtenerRecomendacionesPorLibro)[0][1]).toEqual({ id: 'l1', limit: 6 });
    expect(el().textContent).toContain('También te puede interesar');
    expect(el().textContent).toContain('Refactoring');
    expect(el().textContent).toContain('De la misma categoría');
  });

  it('avisa cuando el libro no existe', async () => {
    await montar({ detalle: () => Promise.reject({ status: 404 }) });

    expect(el().textContent).toContain('No encontramos este libro');
    expect(llamadas(obtenerRecomendacionesPorLibro)).toHaveLength(0);
  });

  it('muestra el error del backend cuando no es un 404', async () => {
    await montar({
      detalle: () => Promise.reject({ status: 500, error: { message: 'Servidor caído.' } }),
    });

    expect(el().textContent).toContain('Servidor caído.');
    expect(el().textContent).not.toContain('No encontramos este libro');
  });

  it('en modo embebido del personal carga por bookId, sin encabezado, y vuelve al inventario', async () => {
    await montar({ embebido: true });
    const volver = vi.fn();
    fixture.componentInstance.backRequested.subscribe(volver);

    expect(el().querySelector('app-site-navbar')).toBeNull();
    expect(el().querySelector('h1')?.textContent).toContain('Design Patterns');
    el().querySelector<HTMLButtonElement>('[data-volver]')!.click();
    expect(volver).toHaveBeenCalled();
  });

  it('trata un id mal formado (400) como libro no encontrado', async () => {
    await montar({
      detalle: () => Promise.reject({ status: 400, error: { message: ['id must be a UUID'] } }),
    });

    expect(el().textContent).toContain('No encontramos este libro');
    expect(el().textContent).not.toContain('id must be a UUID');
  });

  it('en modo embebido hereda el tema activo del panel del personal', async () => {
    await montar({ embebido: true });

    expect(el().querySelector('[data-theme="light"]')).toBeNull();
    expect(el().querySelector('.liquid-glass-vignette')).toBeNull();
    expect(el().querySelector('article')?.className).not.toContain('liquid-glass-modal');
  });

  it('aplica la estética unificada en vista pública con superficie liquid-glass-modal', async () => {
    await montar();

    expect(el().querySelector('.liquid-glass-vignette')).not.toBeNull();
    expect(el().querySelector('article')?.className).toContain('liquid-glass-modal');
    expect(el().querySelector('[data-volver]')?.className).toContain('liquid-glass-pill');
  });
});
