import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Subject } from 'rxjs';
import { Api } from '../../core/api/api';
import { listarSesiones } from '../../core/api/fn/auth/listar-sesiones';
import { obtenerPreguntaSeguridad } from '../../core/api/fn/auth/obtener-pregunta-seguridad';
import { mfaEstado } from '../../core/api/fn/auth-mfa/mfa-estado';
import { obtenerDetalleLibroCatalogo } from '../../core/api/fn/catalogo/obtener-detalle-libro-catalogo';
import { getBookCopiesAdmin } from '../../core/api/fn/libros/get-book-copies-admin';
import { getBooksInventory } from '../../core/api/fn/libros/get-books-inventory';
import { updateBookCopyStatus } from '../../core/api/fn/libros/update-book-copy-status';
import { listarConfiguracionMultas } from '../../core/api/fn/multas/listar-configuracion-multas';
import { listarMultas } from '../../core/api/fn/multas/listar-multas';
import { obtenerKpisCirculacion } from '../../core/api/fn/prestamos/obtener-kpis-circulacion';
import { listarUsuarios } from '../../core/api/fn/usuarios/listar-usuarios';
import { AuthService } from '../../core/auth/auth.service';
import {
  ConnectivityObserverService,
  type EstadoConectividad,
} from '../../core/services/connectivity-observer.service';
import { BibliotecarioDashboardComponent } from './bibliotecario-dashboard.component';

describe('BibliotecarioDashboardComponent: paginación y métricas reales', () => {
  let fixture: ComponentFixture<BibliotecarioDashboardComponent>;
  const invoke = vi.fn();
  const isOnline = signal(true);
  const connectionStatus = signal<EstadoConectividad>('ONLINE');
  const isSyncing = signal(false);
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
        portadaUrl: '/images/book-placeholder.svg',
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
    isOnline.set(true);
    connectionStatus.set('ONLINE');
    isSyncing.set(false);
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
      if (fn === listarSesiones) {
        return Promise.resolve([]);
      }
      if (fn === obtenerPreguntaSeguridad) {
        return Promise.resolve({ configurada: false, pregunta: null, catalogo: [] });
      }
      if (fn === obtenerKpisCirculacion) {
        return Promise.resolve({
          devueltosHoy: 1,
          porVencerHoy: 1,
          prestadosHoy: 2,
          prestamosActivos: 6,
          vencidos: 2,
        });
      }
      if (fn === listarUsuarios) {
        return Promise.resolve({
          data: [],
          meta: { page: 1, limit: 1, totalItems: 3, totalPages: 3 },
        });
      }
      if (fn === listarMultas) {
        return Promise.resolve({
          items: [],
          meta: {
            page: 1,
            limit: 1,
            totalItems: 4,
            totalPages: 4,
            hasNextPage: true,
            hasPreviousPage: false,
          },
        });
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
        {
          provide: ConnectivityObserverService,
          useValue: {
            isOnline,
            connectionStatus,
            isSyncing,
            latencyMs: signal(12),
            lastChecked: signal(new Date()),
            onReconnected$: new Subject<void>().asObservable(),
            verificarSaludInmediata: vi.fn().mockResolvedValue(true),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BibliotecarioDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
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

  it('muestra notificaciones reales de circulación en el encabezado y navega a la sección al pulsar una alerta', async () => {
    const widget = el().querySelector('app-notificaciones-circulacion');
    expect(widget).not.toBeNull();

    const badge = widget?.querySelector('[data-testid="notificaciones-badge"]');
    expect(badge?.textContent?.trim()).toBe('10');

    const bellBtn = widget?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
    bellBtn?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(widget?.querySelector('#notificaciones-circulacion-panel')).not.toBeNull();
    expect(widget?.textContent).toContain('2 préstamos vencidos');
    expect(widget?.textContent).toContain('1 préstamo vence hoy');
    expect(widget?.textContent).toContain('3 solicitudes de registro pendientes');
    expect(widget?.textContent).toContain('4 multas pendientes de cobro');

    widget?.querySelector<HTMLButtonElement>('[data-testid="alerta-multas-pendientes"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['activeSection']()).toBe('MULTAS');
    expect(widget?.querySelector('#notificaciones-circulacion-panel')).toBeNull();
  });

  it('abre el menú lateral en móvil desde el botón hamburguesa, cambia de sección y cierra con backdrop o Escape', async () => {
    const btnMenu = el().querySelector<HTMLButtonElement>('[data-testid="btn-menu-bibliotecario"]');
    const sidebar = el().querySelector<HTMLElement>('[data-testid="sidebar-bibliotecario"]');

    expect(btnMenu).not.toBeNull();
    expect(btnMenu?.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar?.classList.contains('-translate-x-full')).toBe(true);
    expect(el().querySelector('[data-testid="backdrop-menu-bibliotecario"]')).toBeNull();

    btnMenu?.click();
    fixture.detectChanges();

    expect(btnMenu?.getAttribute('aria-expanded')).toBe('true');
    expect(sidebar?.classList.contains('translate-x-0')).toBe(true);
    expect(el().querySelector('[data-testid="backdrop-menu-bibliotecario"]')).not.toBeNull();

    const btnMostrador = [...(sidebar?.querySelectorAll('button') ?? [])].find((b) =>
      b.textContent?.includes('Préstamos y Devoluciones'),
    );
    expect(btnMostrador).toBeDefined();
    btnMostrador?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['activeSection']()).toBe('MOSTRADOR');
    expect(fixture.componentInstance['menuMovilAbierto']()).toBe(false);
    expect(el().querySelector('[data-testid="backdrop-menu-bibliotecario"]')).toBeNull();

    btnMenu?.click();
    fixture.detectChanges();
    el().querySelector<HTMLElement>('[data-testid="backdrop-menu-bibliotecario"]')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['menuMovilAbierto']()).toBe(false);

    btnMenu?.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.componentInstance['menuMovilAbierto']()).toBe(false);
  });

  it('navega a INVENTARIO al buscar desde el header en otra pestaña y soporta Ctrl+K y botón limpiar', async () => {
    const comp = fixture.componentInstance;
    comp['activeSection'].set('MOSTRADOR');
    fixture.detectChanges();

    const inputSuperior = el().querySelector<HTMLInputElement>(
      '[data-testid="input-buscador-superior"]',
    );
    expect(inputSuperior).not.toBeNull();

    const focusSpy = vi.spyOn(inputSuperior!, 'focus');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    expect(focusSpy).toHaveBeenCalled();

    invoke.mockClear();
    inputSuperior!.value = 'BTK-2026-0001';
    inputSuperior!.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    el().querySelector<HTMLButtonElement>('[data-testid="btn-buscar-superior"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp['activeSection']()).toBe('INVENTARIO');
    expect(invoke).toHaveBeenCalledWith(
      getBooksInventory,
      expect.objectContaining({ search: 'BTK-2026-0001' }),
    );

    const btnLimpiar = el().querySelector<HTMLButtonElement>(
      '[data-testid="btn-limpiar-buscador-superior"]',
    );
    expect(btnLimpiar).not.toBeNull();
    btnLimpiar?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(comp['searchInput']()).toBe('');
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({ search: undefined }),
    );
  });

  it('abre y cierra el panel de filtros en Inventario, aplica Categoría, Estado, Adquisición y Orden, y limpia todo', async () => {
    const comp = fixture.componentInstance;
    expect(el().querySelector('[data-testid="panel-filtros-inventario"]')).toBeNull();

    const btnFiltrar = el().querySelector<HTMLButtonElement>(
      '[data-testid="btn-toggle-filtros-inventario"]',
    );
    btnFiltrar?.click();
    fixture.detectChanges();

    expect(btnFiltrar?.getAttribute('aria-expanded')).toBe('true');
    expect(el().querySelector('[data-testid="panel-filtros-inventario"]')).not.toBeNull();

    invoke.mockClear();

    const selCategoria = el().querySelector<HTMLSelectElement>('[data-testid="filtro-categoria"]');
    selCategoria!.value = 'Arquitectura';
    selCategoria!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const selEstado = el().querySelector<HTMLSelectElement>('[data-testid="filtro-estado"]');
    selEstado!.value = 'SOLO_SALA';
    selEstado!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const selAdquisicion = el().querySelector<HTMLSelectElement>(
      '[data-testid="filtro-adquisicion"]',
    );
    selAdquisicion!.value = 'COMPRA';
    selAdquisicion!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const selOrden = el().querySelector<HTMLSelectElement>('[data-testid="filtro-orden"]');
    selOrden!.value = 'title';
    selOrden!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el().querySelector('[data-testid="badge-filtros-activos"]')?.textContent?.trim()).toBe(
      '4',
    );
    expect(invoke).toHaveBeenLastCalledWith(
      getBooksInventory,
      expect.objectContaining({
        categoria: 'Arquitectura',
        estado: 'SOLO_SALA',
        adquisicion: 'COMPRA',
      }),
    );
    expect(comp['catalogService'].sortBy()).toBe('title');

    el()
      .querySelector<HTMLButtonElement>('[data-testid="btn-limpiar-filtros-inventario"]')
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el().querySelector('[data-testid="badge-filtros-activos"]')).toBeNull();
    expect(comp['catalogService'].selectedCategory()).toBeNull();
    expect(comp['catalogService'].selectedAvailability()).toBeNull();
    expect(comp['catalogService'].selectedAcquisition()).toBeNull();
    expect(comp['catalogService'].sortBy()).toBe('relevance');
  });

  it('refleja el estado real de conectividad en el footer de la sidebar', () => {
    const footer = el().querySelector<HTMLElement>('[data-testid="footer-estado-conectividad"]');
    expect(footer?.textContent).toContain('Sistema en línea');

    connectionStatus.set('DEGRADED');
    fixture.detectChanges();
    expect(footer?.textContent).toContain('Conexión lenta');

    isOnline.set(false);
    connectionStatus.set('OFFLINE');
    fixture.detectChanges();
    expect(footer?.textContent).toContain('Sin conexión (Offline)');
  });

  it('fija la sidebar en escritorio, mantiene contraste al hover en botón activo, ubica Catálogo Público en Catálogo y permite volver con la marca', () => {
    const sidebar = el().querySelector<HTMLElement>('[data-testid="sidebar-bibliotecario"]');
    const nav = sidebar?.querySelector('nav');
    expect(sidebar?.classList.contains('md:sticky')).toBe(true);
    expect(sidebar?.classList.contains('md:h-screen')).toBe(true);
    expect(nav?.classList.contains('overflow-y-auto')).toBe(true);

    const seccionCatalogo = sidebar?.querySelector('[data-testid="seccion-catalogo-sidebar"]');
    expect(seccionCatalogo?.querySelector('a[href="/catalogo"]')?.textContent).toContain(
      'Ver Catálogo Público',
    );

    const btnInventario = [...(sidebar?.querySelectorAll('nav button') ?? [])].find((b) =>
      b.textContent?.includes('Inventario General'),
    );
    expect(btnInventario?.getAttribute('aria-current')).toBe('page');
    expect(btnInventario?.classList.contains('bg-indigo-600')).toBe(true);
    expect(btnInventario?.classList.contains('hover:bg-indigo-500')).toBe(true);
    expect(btnInventario?.classList.contains('hover:bg-slate-800/80')).toBe(false);

    fixture.componentInstance['seleccionarSeccion']('CONFIG');
    fixture.detectChanges();
    expect(fixture.componentInstance['activeSection']()).toBe('CONFIG');

    el().querySelector<HTMLButtonElement>('[data-testid="btn-marca-bibliotecario"]')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['activeSection']()).toBe('INVENTARIO');
  });
});
