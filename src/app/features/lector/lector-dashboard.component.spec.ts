import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { listarSesiones } from '../../core/api/fn/auth/listar-sesiones';
import { obtenerPreguntaSeguridad } from '../../core/api/fn/auth/obtener-pregunta-seguridad';
import { obtenerAdeudosPorUsuario } from '../../core/api/fn/multas/obtener-adeudos-por-usuario';
import { obtenerMisPrestamos } from '../../core/api/fn/prestamos/obtener-mis-prestamos';
import { renovarPrestamo } from '../../core/api/fn/prestamos/renovar-prestamo';
import type { MultaDetalladaDto } from '../../core/api/models/multa-detallada-dto';
import type { PanelLectorPrestamosDto } from '../../core/api/models/panel-lector-prestamos-dto';
import { AuthService } from '../../core/auth/auth.service';
import { OFFICIAL_BOOK_COVER_PLACEHOLDER } from '../../shared/directives/book-cover-fallback.directive';
import { LectorDashboardComponent } from './lector-dashboard.component';
import { crearMulta, crearPanel, crearPrestamo } from './testing/prestamos.fixture';

describe('LectorDashboardComponent', () => {
  const invoke = vi.fn();
  const add = vi.fn();
  let fixture: ComponentFixture<LectorDashboardComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (selector: string): string =>
    (el().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const boton = (nombre: string): HTMLButtonElement => {
    const encontrado = [...el().querySelectorAll('button')].find((b) =>
      b.textContent?.includes(nombre),
    );
    if (!encontrado) {
      throw new Error(`No existe el botón ${nombre}`);
    }
    return encontrado;
  };

  async function montar(
    panel: PanelLectorPrestamosDto | null,
    multas: MultaDetalladaDto[] | null = [],
  ): Promise<void> {
    invoke.mockImplementation((fn: unknown) => {
      if (fn === obtenerMisPrestamos) {
        return panel ? Promise.resolve(panel) : Promise.reject({ error: { message: 'Caído' } });
      }
      if (fn === obtenerAdeudosPorUsuario) {
        return multas ? Promise.resolve({ multas }) : Promise.reject({ status: 500 });
      }
      if (fn === renovarPrestamo) {
        return Promise.resolve(crearPrestamo());
      }
      if (fn === listarSesiones) {
        return Promise.resolve([]);
      }
      if (fn === obtenerPreguntaSeguridad) {
        return Promise.resolve({ configurada: false, pregunta: null, catalogo: [] });
      }
      return Promise.reject({ status: 404 });
    });
    fixture = TestBed.createComponent(LectorDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    invoke.mockReset();
    add.mockReset();
    const currentUser = signal({
      id: 'u1',
      nombre: 'Ana',
      apellidos: 'Ruiz',
      limiteLibros: 3,
      diasPrestamo: 14,
    });
    TestBed.configureTestingModule({
      imports: [LectorDashboardComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser, logout: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(MessageService), 'add').mockImplementation(add);
  });

  it('muestra las cuatro métricas reales aunque falle la credencial', async () => {
    await montar(
      crearPanel({
        prestamosActivosCount: 2,
        proximosAVencerCount: 1,
        historialLectura: [crearPrestamo({ id: 'h1', estado: 'DEVUELTO' })],
        multasPendientesTotal: 1500,
      }),
    );

    expect(texto('[data-testid="metrica-activos"]')).toContain('2 / 3 permitidos');
    expect(texto('[data-testid="metrica-por-vencer"]')).toContain('1');
    expect(texto('[data-testid="metrica-historial"]')).toContain('1');
    expect(texto('[data-testid="metrica-adeudo"]')).toContain('$1,500.00');
  });

  it('distingue En tiempo, Por vencer y Vencido', async () => {
    await montar(
      crearPanel({
        prestamosActivos: [
          crearPrestamo({ id: 'a' }),
          crearPrestamo({ id: 'b', estatusVigencia: 'POR_VENCER' }),
          crearPrestamo({ id: 'c', estatusVigencia: 'VENCIDO' }),
        ],
      }),
    );

    const estatus = [...el().querySelectorAll('[data-testid="estatus"]')].map((e) =>
      e.textContent?.trim(),
    );
    expect(estatus[0]).toContain('En tiempo');
    expect(estatus[1]).toContain('Por vencer');
    expect(estatus[2]).toContain('Vencido');
  });

  it('muestra el historial con su fecha de devolución', async () => {
    await montar(
      crearPanel({
        historialLectura: [
          crearPrestamo({
            id: 'h1',
            estado: 'DEVUELTO',
            estatusVigencia: 'DEVUELTO',
            fechaDevolucionReal: '2026-11-20T18:00:00.000Z',
          }),
        ],
      }),
    );

    boton('Historial de Devoluciones').click();
    fixture.detectChanges();

    expect(texto('table')).toContain('20 NOV 2026');
    expect(texto('table')).not.toContain('Renovar');
  });

  it('deshabilita Renovar fuera de ventana y muestra la fecha de habilitación', async () => {
    await montar(
      crearPanel({
        prestamosActivos: [
          crearPrestamo({
            estatusVigencia: 'EN_TIEMPO',
            diasRestantes: 8,
            renovacionesDisponibles: 1,
            renovacionesUsadas: 0,
            puedeRenovarse: false,
            fechaHabilitacionRenovacion: '2026-11-29T18:00:00.000Z',
          }),
        ],
      }),
    );

    expect(boton('Renovar').disabled).toBe(true);
    expect(texto('[data-testid="activos"]')).toContain('Disponible a partir del 29/11/2026');
    expect(texto('[data-testid="metrica-renovaciones"]')).toContain('0 disponibles');
  });

  it('permite renovar dentro de ventana y bloquea al consumir la única renovación', async () => {
    const inicial = crearPrestamo({
      id: 'p1',
      estatusVigencia: 'POR_VENCER',
      diasRestantes: 2,
      renovacionesUsadas: 0,
      renovacionesDisponibles: 1,
      puedeRenovarse: true,
    });
    const renovado = crearPrestamo({
      id: 'p1',
      estatusVigencia: 'EN_TIEMPO',
      diasRestantes: 16,
      renovacionesUsadas: 1,
      renovacionesDisponibles: 0,
      puedeRenovarse: false,
      fechaHabilitacionRenovacion: null,
      motivoNoRenovable: 'Ya utilizaste tu única renovación',
    });

    await montar(crearPanel({ prestamosActivos: [inicial] }));
    expect(boton('Renovar').disabled).toBe(false);

    let llamadasPanel = 0;
    invoke.mockImplementation((fn: unknown) => {
      if (fn === renovarPrestamo) {
        return Promise.resolve(renovado);
      }
      if (fn === obtenerMisPrestamos) {
        llamadasPanel += 1;
        return Promise.resolve(
          crearPanel({ prestamosActivos: [llamadasPanel >= 1 ? renovado : inicial] }),
        );
      }
      return Promise.resolve({ multas: [] });
    });

    boton('Renovar').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(renovarPrestamo, { id: 'p1' });
    expect(boton('Renovar').disabled).toBe(true);
    expect(texto('[data-testid="activos"]')).toContain('Ya utilizaste tu única renovación');
    expect(texto('[data-testid="activos"]')).toContain('1 de 1 utilizadas');
  });

  it('deshabilita Renovar y explica el motivo', async () => {
    await montar(crearPanel({ multasPendientesTotal: 50 }));

    expect(boton('Renovar').disabled).toBe(true);
    expect(texto('[data-testid="activos"]')).toContain('Tienes adeudos pendientes.');
  });

  it('renueva y confirma con un aviso', async () => {
    await montar(crearPanel());

    boton('Renovar').click();
    await fixture.whenStable();

    expect(invoke).toHaveBeenCalledWith(renovarPrestamo, { id: 'p1' });
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('avisa con el mensaje del backend si la renovación se rechaza', async () => {
    await montar(crearPanel());
    invoke.mockRejectedValueOnce({ status: 409, error: { message: 'Límite alcanzado.' } });

    boton('Renovar').click();
    await fixture.whenStable();

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'Límite alcanzado.' }),
    );
  });

  it('indica los días de atraso de un préstamo vencido', async () => {
    await montar(
      crearPanel({
        prestamosActivos: [
          crearPrestamo({ estatusVigencia: 'VENCIDO', diasRestantes: 0, diasRetraso: 10 }),
        ],
      }),
    );

    expect(texto('[data-testid="activos"]')).toContain('Vencido hace 10 día(s)');
    expect(texto('[data-testid="activos"]')).not.toContain('Vence hoy');
  });

  it('un doble clic en Renovar produce un solo aviso', async () => {
    await montar(crearPanel());

    const renovar = boton('Renovar');
    renovar.click();
    renovar.click();
    await fixture.whenStable();

    expect(add).toHaveBeenCalledTimes(1);
  });

  it('no muestra ceros falsos si no se cargaron los préstamos', async () => {
    await montar(null);

    for (const metrica of ['activos', 'por-vencer', 'historial', 'adeudo']) {
      expect(texto(`[data-testid="metrica-${metrica}"]`)).toContain('—');
    }
    expect(texto('[data-testid="metrica-adeudo"]')).not.toContain('$0.00');
  });

  it('filtra por título, autor o signatura', async () => {
    const otro = crearPrestamo({ id: 'p2' });
    otro.ejemplar = { ...otro.ejemplar, titulo: 'Clean Architecture', autor: 'Robert Martin' };
    await montar(crearPanel({ prestamosActivos: [crearPrestamo(), otro] }));

    const filtro = el().querySelector<HTMLInputElement>('input[aria-label="Filtrar préstamos"]');
    if (!filtro) {
      throw new Error('No existe el filtro');
    }
    filtro.value = 'martin';
    filtro.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(texto('[data-testid="activos"]')).toContain('Clean Architecture');
    expect(texto('[data-testid="activos"]')).not.toContain('Design Patterns');
  });

  it('muestra renovaciones disponibles y los días reales de extensión', async () => {
    await montar(
      crearPanel({
        prestamosActivos: [crearPrestamo({ renovacionesDisponibles: 2, puedeRenovarse: true })],
      }),
    );

    expect(texto('[data-testid="metrica-renovaciones"]')).toContain('2 disponibles');
    expect(boton('Renovar').textContent).toContain('+14 días');
  });

  it('resume las devoluciones recientes y enlaza al historial completo', async () => {
    const devueltos = ['h1', 'h2', 'h3'].map((id, indice) =>
      crearPrestamo({
        id,
        estado: 'DEVUELTO',
        estatusVigencia: 'DEVUELTO',
        diasRetraso: indice === 0 ? 4 : 0,
        fechaDevolucionReal: `2026-11-${10 + indice}T18:00:00.000Z`,
      }),
    );
    await montar(crearPanel({ historialLectura: devueltos }));

    expect(el().querySelectorAll('table tbody tr')).toHaveLength(2);
    expect(texto('table')).toContain('12 NOV 2026');
    expect(texto('[data-testid="metrica-historial"]')).toContain('67% entregados a tiempo');

    boton('Ver todas').click();
    fixture.detectChanges();
    expect(el().querySelectorAll('table tbody tr')).toHaveLength(3);
    expect(texto('table')).toContain('Devuelto con retraso');
  });

  it('lista primero el préstamo más urgente', async () => {
    await montar(
      crearPanel({
        prestamosActivos: [
          crearPrestamo({ id: 'tarde', fechaLimite: '2026-12-10T00:00:00.000Z' }),
          crearPrestamo({ id: 'pronto', fechaLimite: '2026-11-25T18:00:00.000Z' }),
        ],
      }),
    );

    expect(el().querySelector('[data-testid="activos"] li')?.textContent).toContain('25 NOV 2026');
  });

  it('muestra en cada devolución sus multas, daños y estado de pago', async () => {
    await montar(
      crearPanel({
        historialLectura: [
          crearPrestamo({ id: 'h1', estado: 'DEVUELTO', devueltoConDanos: true }),
          crearPrestamo({ id: 'h2', estado: 'DEVUELTO' }),
        ],
      }),
      [
        crearMulta(),
        crearMulta({ id: 'm2', motivo: 'RETRASO', estado: 'PAGADA_EFECTIVO', monto: 45 }),
      ],
    );

    const filas = [...el().querySelectorAll('table tbody tr')].map((f) =>
      (f.textContent ?? '').replace(/\s+/g, ' '),
    );
    expect(filas[0]).toContain('Con daños');
    expect(filas[0]).toContain('$500.00');
    expect(filas[0]).toContain('Daño del material');
    expect(filas[0]).toContain('Pendiente');
    expect(filas[0]).toContain('$45.00');
    expect(filas[0]).toContain('Pagada');
    expect(filas[1]).toContain('Sin multa');
  });

  it('no afirma que no hay multas si no pudo consultarlas', async () => {
    await montar(
      crearPanel({ historialLectura: [crearPrestamo({ id: 'h1', estado: 'DEVUELTO' })] }),
      null,
    );

    expect(texto('table')).toContain('No disponible');
    expect(texto('table')).not.toContain('Sin multa');
  });

  it('muestra la multa de un préstamo activo', async () => {
    await montar(crearPanel(), [crearMulta({ prestamoId: 'p1', motivo: 'RETRASO', monto: 60 })]);

    expect(texto('[data-testid="activos"]')).toContain('$60.00');
  });

  it('usa la portada oficial cuando el libro no tiene imagen', async () => {
    await montar(crearPanel());

    expect(el().querySelector('[data-testid="activos"] img')?.getAttribute('src')).toBe(
      OFFICIAL_BOOK_COVER_PLACEHOLDER,
    );
  });

  it('muestra el estado vacío', async () => {
    await montar(crearPanel({ prestamosActivos: [], prestamosActivosCount: 0 }));

    expect(el().textContent).toContain('No tienes préstamos en curso');
  });

  it('muestra el error de préstamos con opción de reintentar', async () => {
    await montar(null);

    expect(el().textContent).toContain('Caído');
    expect(boton('Reintentar')).toBeTruthy();
  });

  it('no ofrece servicios sin función', async () => {
    await montar(crearPanel());

    expect(el().textContent).not.toContain('Reservar Cubículo');
    expect(el().textContent).not.toContain('Repositorio de Tesis');
  });
});
