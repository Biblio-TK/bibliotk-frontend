import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { buscarLibrosCatalogo } from '../../core/api/fn/catalogo/buscar-libros-catalogo';
import { listarCategoriasCatalogo } from '../../core/api/fn/catalogo/listar-categorias-catalogo';
import { obtenerRecomendacionesPorLector } from '../../core/api/fn/catalogo/obtener-recomendaciones-por-lector';
import { AuthService } from '../../core/auth/auth.service';
import { CatalogoComponent } from './catalogo.component';
import { CatalogoPublicoService } from './services/catalogo-publico.service';
import { crearTarjeta } from './testing/catalogo.fixture';

const RUTAS: Record<string, string> = {
  ADMIN: '/admin',
  BIBLIOTECARIO: '/bibliotecario',
  LECTOR: '/lector',
};

function pagina(hasNextPage = false) {
  return {
    items: [crearTarjeta()],
    meta: {
      page: 1,
      limit: 12,
      totalItems: hasNextPage ? 20 : 1,
      totalPages: hasNextPage ? 2 : 1,
      hasNextPage,
      hasPreviousPage: false,
    },
  };
}

describe('CatalogoComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<CatalogoComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  // La búsqueda va envuelta para poder cancelarse: se identifica por su PATH.
  const llamadas = (fn: { PATH: string }) =>
    invoke.mock.calls.filter(([f]) => (f as { PATH?: string }).PATH === fn.PATH);
  const ultimaBusqueda = () => llamadas(buscarLibrosCatalogo).at(-1)?.[1];

  async function estabilizar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  async function montar(
    rol: string | null,
    opciones: {
      q?: string;
      error?: boolean;
      hasNextPage?: boolean;
      categorias?: {
        id: number;
        nombre: string;
        descripcion: string | null;
        totalLibros: number;
      }[];
      previo?: (s: CatalogoPublicoService) => void;
    } = {},
  ): Promise<void> {
    const usuario = rol ? { id: 'u1', nombre: 'Ana', rol } : null;
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === listarCategoriasCatalogo) {
        return Promise.resolve(
          opciones.categorias ?? [
            { id: 5, nombre: 'Tecnología', descripcion: null, totalLibros: 7 },
            { id: 6, nombre: 'Historia', descripcion: null, totalLibros: 3 },
          ],
        );
      }
      if (fn === obtenerRecomendacionesPorLector) {
        return Promise.resolve([
          {
            ...crearTarjeta({ id: 'r1', titulo: 'Refactoring' }),
            motivoRecomendacion: 'MISMO_AUTOR',
          },
        ]);
      }
      if (opciones.error) {
        return Promise.reject({ error: { message: 'Catálogo fuera de servicio.' } });
      }
      return Promise.resolve(pagina(opciones.hasNextPage));
    });

    TestBed.configureTestingModule({
      imports: [CatalogoComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(usuario),
            isAuthenticated: signal(!!usuario),
            getRedirectUrlForRole: (r: string) => RUTAS[r] ?? '/lector',
            logout: vi.fn(),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(opciones.q ? { q: opciones.q } : {}) },
          },
        },
      ],
    });
    opciones.previo?.(TestBed.inject(CatalogoPublicoService));
    fixture = TestBed.createComponent(CatalogoComponent);
    await estabilizar();
  }

  it('muestra el encabezado público al visitante, sin accesos del lector', async () => {
    await montar(null);

    expect(el().querySelector('header a.nav-link[href="/"]')?.textContent).toContain('Inicio');
    expect(el().querySelector('header a.nav-link[href="/catalogo"]')?.textContent).toContain(
      'Catálogo',
    );
    expect(el().querySelector('header a[href^="/login"]')?.textContent).toContain('Iniciar Sesión');
    expect(el().querySelector('header button[aria-label*="modo"]')).not.toBeNull();
    expect(el().textContent).not.toContain('Mi Credencial');
    expect(el().textContent).not.toContain('Mis Préstamos');
    expect(el().textContent).not.toContain('Recomendado para ti');
    expect(llamadas(obtenerRecomendacionesPorLector)).toHaveLength(0);
  });

  it('muestra libros con disponibilidad y ubicación reales a todos', async () => {
    await montar(null);

    const texto = el().textContent ?? '';
    expect(texto).toContain('Design Patterns');
    expect(texto).toContain('Disponible ahora');
    expect(texto).toContain('Pasillo A-02');
    expect(texto).toContain('Estante 04');
  });

  it('al lector le da su panel y sus recomendaciones', async () => {
    await montar('LECTOR');

    expect(el().querySelector('header a[href="/lector"]')?.textContent).toContain('Mi panel');
    expect(el().querySelector('header a[href^="/login"]')).toBeNull();
    expect(llamadas(obtenerRecomendacionesPorLector)[0][1]).toEqual({ usuarioId: 'u1', limit: 6 });
    expect(el().textContent).toContain('Recomendado para ti');
    expect(el().textContent).toContain('Refactoring');
    expect(el().textContent).toContain('Del mismo autor');
  });

  it('al personal lo manda a su panel y no le pide recomendaciones', async () => {
    await montar('BIBLIOTECARIO');

    expect(el().querySelector('header a[href="/bibliotecario"]')?.textContent).toContain(
      'Mi panel',
    );
    expect(llamadas(obtenerRecomendacionesPorLector)).toHaveLength(0);
    expect(el().textContent).not.toContain('Recomendado para ti');
  });

  it('lista las categorías reales con su conteo y filtra por una', async () => {
    await montar(null);

    const boton = [...el().querySelectorAll<HTMLButtonElement>('[data-categoria]')].find((b) =>
      b.textContent?.includes('Historia'),
    );
    expect(boton?.textContent).toContain('3');
    boton?.click();
    await estabilizar();

    expect(ultimaBusqueda()).toEqual(expect.objectContaining({ categoriaId: 6, page: 1 }));
  });

  it('envía la búsqueda, la disponibilidad y el orden al servidor sin selector de formato', async () => {
    await montar(null);

    expect(el().querySelector('#formato-catalogo')).toBeNull();

    const buscador = el().querySelector<HTMLInputElement>('#busqueda-catalogo')!;
    buscador.value = 'gamma';
    buscador.dispatchEvent(new Event('input'));
    el().querySelector<HTMLFormElement>('form[role="search"]')!.dispatchEvent(new Event('submit'));
    await estabilizar();
    expect(ultimaBusqueda()).toEqual(expect.objectContaining({ busqueda: 'gamma' }));
    expect(ultimaBusqueda()).not.toHaveProperty('formato');

    const disponibilidad = el().querySelector<HTMLSelectElement>('#disponibilidad-catalogo')!;
    expect([...disponibilidad.options].map((o) => o.textContent?.trim())).toEqual([
      'Todas',
      'Disponible ahora',
      'Solo consulta en sala',
      'No disponible',
    ]);
    disponibilidad.value = 'NO_DISPONIBLE';
    disponibilidad.dispatchEvent(new Event('change'));
    await estabilizar();
    expect(ultimaBusqueda()).toEqual(expect.objectContaining({ disponibilidad: 'NO_DISPONIBLE' }));
    expect(ultimaBusqueda()).not.toHaveProperty('soloDisponibles');

    const orden = el().querySelector<HTMLSelectElement>('#orden-catalogo')!;
    orden.value = 'TITULO_ASC';
    orden.dispatchEvent(new Event('change'));
    await estabilizar();
    expect(ultimaBusqueda()).toEqual(expect.objectContaining({ orden: 'TITULO_ASC', page: 1 }));
  });

  it('arranca con la búsqueda que llega en ?q=', async () => {
    await montar(null, { q: 'patrones' });

    expect(llamadas(buscarLibrosCatalogo)).toHaveLength(1);
    expect(ultimaBusqueda()).toEqual(expect.objectContaining({ busqueda: 'patrones' }));
  });

  it('pasa de página en el servidor', async () => {
    await montar(null, { hasNextPage: true });

    el().querySelector<HTMLButtonElement>('button[aria-label="Página siguiente"]')!.click();
    await estabilizar();

    expect(ultimaBusqueda()).toEqual(expect.objectContaining({ page: 2 }));
  });

  it('abre la ficha pública del libro sin pedir sesión', async () => {
    await montar(null);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    el().querySelector<HTMLElement>('app-book-card article')!.click();

    expect(navegar).toHaveBeenCalledWith(['/catalogo', 'l1']);
    expect(el().textContent).not.toContain('Inicia sesión para');
  });

  it('muestra el error del backend y permite reintentar', async () => {
    await montar(null, { error: true });

    expect(el().textContent).toContain('Catálogo fuera de servicio.');
    const antes = llamadas(buscarLibrosCatalogo).length;
    el().querySelector<HTMLButtonElement>('[data-reintentar]')!.click();
    await estabilizar();
    expect(llamadas(buscarLibrosCatalogo).length).toBe(antes + 1);
  });

  it('al volver al catálogo conserva todos los filtros y los muestra', async () => {
    await montar(null, {
      previo: (s) => {
        s.busqueda.set('borges');
        s.categoriaId.set(6);
        s.orden.set('TITULO_ASC');
      },
    });

    expect(ultimaBusqueda()).toEqual(
      expect.objectContaining({ busqueda: 'borges', categoriaId: 6, orden: 'TITULO_ASC' }),
    );
    expect(el().querySelector<HTMLInputElement>('#busqueda-catalogo')!.value).toBe('borges');
    expect(el().querySelector<HTMLSelectElement>('#orden-catalogo')!.value).toBe('TITULO_ASC');
  });

  it('una búsqueda que llega en ?q= empieza con los demás filtros limpios', async () => {
    await montar(null, {
      q: 'patrones',
      previo: (s) => {
        s.categoriaId.set(6);
        s.disponibilidad.set('PRESTAMO_EN_SALA');
      },
    });

    const params = ultimaBusqueda();
    expect(params).toEqual(expect.objectContaining({ busqueda: 'patrones', page: 1 }));
    expect(params).not.toHaveProperty('categoriaId');
    expect(params).not.toHaveProperty('disponibilidad');
  });

  it('usa el sistema visual unificado y permite limpiar la búsqueda desde el campo', async () => {
    await montar(null, { q: 'arquitectura' });

    expect(el().querySelector('.liquid-glass-vignette')).not.toBeNull();
    expect(el().querySelector('aside.liquid-glass-modal')).not.toBeNull();
    expect(el().querySelector('form[role="search"] button[type="submit"]')?.className).toContain(
      'btn-solid-brand',
    );
    expect(el().querySelector('app-book-card article')?.className).toContain('liquid-glass-card');

    const limpiarBtn = el().querySelector<HTMLButtonElement>(
      'button[aria-label="Limpiar búsqueda"]',
    );
    expect(limpiarBtn).not.toBeNull();
    limpiarBtn!.click();
    await estabilizar();

    expect(el().querySelector<HTMLInputElement>('#busqueda-catalogo')!.value).toBe('');
    expect(ultimaBusqueda()).not.toHaveProperty('busqueda');
  });

  describe('buscador', () => {
    const campo = (): HTMLInputElement =>
      el().querySelector<HTMLInputElement>('#busqueda-catalogo')!;
    const escribir = (valor: string): void => {
      campo().value = valor;
      campo().dispatchEvent(new Event('input'));
    };
    const esperarDebounce = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 400));
    const resumen = (): string =>
      el()
        .querySelector('[data-testid="resumen-busqueda"]')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim() ?? '';

    it('muestra un único botón de limpiar y oculta la × nativa de WebKit', async () => {
      await montar(null, { q: 'gamma' });

      expect(el().querySelectorAll('button[aria-label="Limpiar búsqueda"]')).toHaveLength(1);
      expect(campo().classList.contains('busqueda-catalogo')).toBe(true);
      const estilos = [...document.querySelectorAll('style')].map((e) => e.textContent).join('');
      expect(estilos).toContain('::-webkit-search-cancel-button');
    });

    it('agregar espacios al final no dispara otra búsqueda', async () => {
      await montar(null);
      const antes = llamadas(buscarLibrosCatalogo).length;

      escribir('gamma');
      await esperarDebounce();
      await estabilizar();
      expect(llamadas(buscarLibrosCatalogo)).toHaveLength(antes + 1);

      escribir('gamma   ');
      await esperarDebounce();
      await estabilizar();
      escribir('  gamma');
      await esperarDebounce();
      await estabilizar();

      expect(llamadas(buscarLibrosCatalogo)).toHaveLength(antes + 1);
      expect(ultimaBusqueda()).toEqual(expect.objectContaining({ busqueda: 'gamma' }));
    });

    it('Escape limpia la búsqueda y deja el foco en el campo', async () => {
      await montar(null, { q: 'gamma' });
      campo().focus();

      campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await estabilizar();

      expect(campo().value).toBe('');
      expect(ultimaBusqueda()).not.toHaveProperty('busqueda');
      expect(document.activeElement).toBe(campo());
    });

    it('el botón × devuelve el foco al campo', async () => {
      await montar(null, { q: 'gamma' });

      el().querySelector<HTMLButtonElement>('button[aria-label="Limpiar búsqueda"]')!.click();
      await estabilizar();

      expect(document.activeElement).toBe(campo());
    });

    it('sincroniza ?q= en la URL sin crear historial', async () => {
      await montar(null);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      escribir(' algoritmos ');
      el().querySelector('form[role="search"]')!.dispatchEvent(new Event('submit'));
      await estabilizar();

      expect(navegar).toHaveBeenLastCalledWith([], {
        queryParams: { q: 'algoritmos' },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });

      el().querySelector<HTMLButtonElement>('button[aria-label="Limpiar búsqueda"]')!.click();
      await estabilizar();
      expect(navegar).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({ queryParams: { q: null } }),
      );
    });

    it('al recargar /catalogo?q=algoritmos busca ese término sin reescribir la URL', async () => {
      const navegar = vi.fn().mockResolvedValue(true);
      await montar(null, {
        q: 'algoritmos',
        previo: () => vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(navegar),
      });

      expect(ultimaBusqueda()).toEqual(expect.objectContaining({ busqueda: 'algoritmos' }));
      expect(campo().value).toBe('algoritmos');
      expect(navegar).not.toHaveBeenCalled();
    });

    it('si ?q= coincide con la búsqueda conservada mantiene los demás filtros', async () => {
      await montar(null, {
        q: 'borges',
        previo: (s) => {
          s.busqueda.set('borges');
          s.categoriaId.set(6);
        },
      });

      expect(ultimaBusqueda()).toEqual(
        expect.objectContaining({ busqueda: 'borges', categoriaId: 6 }),
      );
    });

    it('muestra el spinner mientras consulta y luego el resumen del término', async () => {
      await montar(null);
      let responder: (valor: unknown) => void = () => undefined;
      const base = invoke.getMockImplementation()!;
      invoke.mockImplementation((fn: { PATH?: string }, params: unknown) =>
        fn.PATH === buscarLibrosCatalogo.PATH
          ? new Promise((resolve) => (responder = resolve))
          : base(fn, params),
      );

      escribir('gamma');
      el().querySelector('form[role="search"]')!.dispatchEvent(new Event('submit'));
      await estabilizar();
      expect(el().querySelector('[data-testid="busqueda-cargando"]')).not.toBeNull();
      expect(campo().getAttribute('aria-busy')).toBe('true');
      expect(resumen()).toContain('Buscando «gamma»');

      responder(pagina());
      await estabilizar();
      expect(el().querySelector('[data-testid="busqueda-cargando"]')).toBeNull();
      expect(resumen()).toBe('1 resultado para «gamma»');
    });

    it('sin coincidencias ofrece limpiar la búsqueda', async () => {
      await montar(null);
      const base = invoke.getMockImplementation()!;
      invoke.mockImplementation((fn: { PATH?: string }, params: unknown) =>
        fn.PATH === buscarLibrosCatalogo.PATH
          ? Promise.resolve({ items: [], meta: { ...pagina().meta, totalItems: 0, totalPages: 0 } })
          : base(fn, params),
      );

      escribir('zzz');
      el().querySelector('form[role="search"]')!.dispatchEvent(new Event('submit'));
      await estabilizar();
      expect(resumen()).toContain('Sin coincidencias para «zzz»');

      el().querySelector<HTMLButtonElement>('[data-testid="limpiar-sin-resultados"]')!.click();
      await estabilizar();
      expect(campo().value).toBe('');
      expect(ultimaBusqueda()).not.toHaveProperty('busqueda');
      expect(document.activeElement).toBe(campo());
    });
  });

  describe('filtros visuales y chips activos', () => {
    it('restablece visualmente disponibilidad, orden y chips al pulsar "Limpiar filtros"', async () => {
      await montar(null);

      const disponibilidad = el().querySelector<HTMLSelectElement>('#disponibilidad-catalogo')!;
      const orden = el().querySelector<HTMLSelectElement>('#orden-catalogo')!;

      disponibilidad.value = 'NO_DISPONIBLE';
      disponibilidad.dispatchEvent(new Event('change'));
      orden.value = 'TITULO_ASC';
      orden.dispatchEvent(new Event('change'));
      await estabilizar();

      expect(el().querySelector('[data-testid="chips-filtros-activos"]')?.textContent).toContain(
        'No disponible',
      );

      const limpiar = [...el().querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Limpiar filtros'),
      );
      limpiar!.click();
      await estabilizar();

      expect(disponibilidad.value).toBe('');
      expect(orden.value).toBe('RELEVANCIA');
      expect(el().querySelector('[data-testid="chips-filtros-activos"]')).toBeNull();
      expect(ultimaBusqueda()).toEqual({ page: 1, limit: 12, orden: 'RELEVANCIA' });
    });

    it('permite quitar filtros individuales desde los chips activos', async () => {
      await montar(null);

      el().querySelector<HTMLButtonElement>('[data-categoria="6"]')!.click();
      const disponibilidad = el().querySelector<HTMLSelectElement>('#disponibilidad-catalogo')!;
      disponibilidad.value = 'PRESTAMO_EN_SALA';
      disponibilidad.dispatchEvent(new Event('change'));
      await estabilizar();

      const chips = () =>
        el().querySelector('[data-testid="chips-filtros-activos"]')?.textContent ?? '';
      expect(chips()).toContain('Historia');
      expect(chips()).toContain('Solo consulta en sala');

      el()
        .querySelector<HTMLButtonElement>('button[aria-label="Quitar filtro Disponibilidad"]')!
        .click();
      await estabilizar();

      expect(disponibilidad.value).toBe('');
      expect(chips()).not.toContain('Solo consulta en sala');
      expect(chips()).toContain('Historia');
      expect(ultimaBusqueda()).toEqual(expect.objectContaining({ categoriaId: 6 }));
      expect(ultimaBusqueda()).not.toHaveProperty('disponibilidad');
    });

    it('alterna el panel colapsable de filtros en vista móvil', async () => {
      await montar(null);

      const toggle = el().querySelector<HTMLButtonElement>('[data-testid="toggle-filtros-movil"]')!;
      const panel = el().querySelector<HTMLElement>('#panel-filtros-catalogo')!;

      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.textContent).toContain('Mostrar filtros');
      expect(panel.className).toContain('hidden');

      toggle.click();
      await estabilizar();

      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.textContent).toContain('Ocultar filtros');
      expect(panel.className).not.toContain('hidden');
    });

    it('ordena categorías por volumen y limita progresivamente (3 tablet, 5 escritorio) con botón expandir/colapsar', async () => {
      const ochoCategorias = [
        { id: 1, nombre: 'Artes', descripcion: null, totalLibros: 0 },
        { id: 2, nombre: 'Historia Regional', descripcion: null, totalLibros: 3 },
        { id: 3, nombre: 'Ciencias', descripcion: null, totalLibros: 0 },
        { id: 4, nombre: 'Divulgación Científica', descripcion: null, totalLibros: 1 },
        { id: 5, nombre: 'Tecnología', descripcion: null, totalLibros: 7 },
        { id: 6, nombre: 'Ensayo', descripcion: null, totalLibros: 2 },
        { id: 7, nombre: 'Novela', descripcion: null, totalLibros: 5 },
        { id: 8, nombre: 'Poesía', descripcion: null, totalLibros: 1 },
      ];
      await montar(null, { categorias: ochoCategorias });

      const botonesCategoria = () =>
        Array.from(el().querySelectorAll<HTMLButtonElement>('button[data-categoria]'));

      // Inicialmente máximo 5 en escritorio, ordenadas por totalLibros desc y desempate alfabético
      expect(botonesCategoria().map((b) => Number(b.dataset['categoria']))).toEqual([
        5, // Tecnología (7)
        7, // Novela (5)
        2, // Historia Regional (3)
        6, // Ensayo (2)
        4, // Divulgación Científica (1) vs Poesía (1) -> D antes de P
      ]);

      // Índices 3 y 4 quedan ocultos en tablet (hidden) y visibles en escritorio (lg:flex)
      expect(botonesCategoria()[2].classList.contains('hidden')).toBe(false);
      expect(botonesCategoria()[3].classList.contains('hidden')).toBe(true);
      expect(botonesCategoria()[3].classList.contains('lg:flex')).toBe(true);
      expect(botonesCategoria()[4].classList.contains('hidden')).toBe(true);
      expect(botonesCategoria()[4].classList.contains('lg:flex')).toBe(true);

      const toggleCategorias = el().querySelector<HTMLButtonElement>(
        '[data-testid="toggle-mas-categorias"]',
      )!;
      expect(toggleCategorias.getAttribute('aria-expanded')).toBe('false');
      expect(toggleCategorias.textContent).toContain('Ver todas las categorías (8)');

      toggleCategorias.click();
      await estabilizar();

      expect(toggleCategorias.getAttribute('aria-expanded')).toBe('true');
      expect(toggleCategorias.textContent).toContain('Ver menos categorías');
      expect(botonesCategoria().map((b) => Number(b.dataset['categoria']))).toEqual([
        5, 7, 2, 6, 4, 8, 1, 3,
      ]);
      expect(botonesCategoria()[3].classList.contains('hidden')).toBe(false);

      toggleCategorias.click();
      await estabilizar();

      expect(botonesCategoria()).toHaveLength(5);
    });

    it('filtra desde el selector móvil de categorías y se reinicia al limpiar filtros', async () => {
      await montar(null);

      const selectMovil = el().querySelector<HTMLSelectElement>('#categoria-catalogo-movil')!;
      expect(selectMovil).not.toBeNull();
      expect(selectMovil.value).toBe('');

      selectMovil.value = '6';
      selectMovil.dispatchEvent(new Event('change'));
      await estabilizar();

      expect(ultimaBusqueda()).toEqual(expect.objectContaining({ categoriaId: 6 }));
      expect(el().querySelector('[data-testid="chips-filtros-activos"]')?.textContent).toContain(
        'Historia',
      );

      const botonLimpiar = Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent?.includes('Limpiar filtros'),
      )!;
      botonLimpiar.click();
      await estabilizar();

      expect(selectMovil.value).toBe('');
      expect(ultimaBusqueda()).not.toHaveProperty('categoriaId');
    });

    it('mantiene alineado el panel de filtros sin lg:top-24 ni overflow-x-hidden', async () => {
      await montar(null);

      const raiz = el().querySelector<HTMLElement>('.min-h-screen')!;
      const aside = el().querySelector<HTMLElement>('aside.filtros-panel.liquid-glass-modal')!;
      const estilosInyectados = Array.from(document.querySelectorAll('style'))
        .map((s) => s.textContent ?? '')
        .join('\n');

      expect(raiz).not.toBeNull();
      expect(raiz.classList.contains('overflow-x-clip')).toBe(true);
      expect(el().querySelector('.overflow-x-hidden')).toBeNull();
      expect(aside).not.toBeNull();
      expect(aside.classList.contains('lg:top-24')).toBe(false);
      expect(estilosInyectados).toContain('aside.filtros-panel');
      expect(estilosInyectados).toContain('position: sticky');
    });
  });
});
