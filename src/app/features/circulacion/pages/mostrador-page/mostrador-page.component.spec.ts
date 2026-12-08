import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import type { KpisCirculacionDto } from '../../../../core/api/models/kpis-circulacion-dto';
import type { PrestamoDetalladoDto } from '../../../../core/api/models/prestamo-detallado-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { crearPrestamo } from '../../../lector/testing/prestamos.fixture';
import {
  type EjemplarEnTallerMostrador,
  type FiltroEstadoAuditoria,
  type LectorValidadoMostrador,
  MostradorCirculacionService,
} from '../../services/mostrador-circulacion.service';
import { MostradorPageComponent } from './mostrador-page.component';

function crearStubMostrador(
  buscarMock: ReturnType<typeof vi.fn>,
  renovarMock: ReturnType<typeof vi.fn>,
): Pick<
  MostradorCirculacionService,
  | 'kpis'
  | 'movimientos'
  | 'ejemplaresEnTaller'
  | 'cargandoTaller'
  | 'cargandoTabla'
  | 'exportando'
  | 'pagina'
  | 'totalItems'
  | 'totalPaginas'
  | 'desde'
  | 'hasta'
  | 'filtroEstado'
  | 'cargarTodo'
  | 'cargarEjemplaresEnTaller'
  | 'irAPagina'
  | 'buscarPrestamoActivoParaDevolucion'
  | 'obtenerPrecioLibroEstimado'
  | 'renovarPrestamo'
  | 'validarLectorMostrador'
  | 'mensajeDeError'
  | 'obtenerMontoMultaPrestamo'
> {
  return {
    kpis: signal<KpisCirculacionDto>({
      prestamosActivos: 0,
      porVencerHoy: 0,
      vencidos: 0,
      prestadosHoy: 0,
      devueltosHoy: 0,
    }),
    movimientos: signal<PrestamoDetalladoDto[]>([]),
    ejemplaresEnTaller: signal<EjemplarEnTallerMostrador[]>([]),
    cargandoTaller: signal<boolean>(false),
    cargandoTabla: signal<boolean>(false),
    exportando: signal<boolean>(false),
    pagina: signal<number>(1),
    totalItems: signal<number>(0),
    totalPaginas: signal<number>(1),
    desde: signal<number>(0),
    hasta: signal<number>(0),
    filtroEstado: signal<FiltroEstadoAuditoria>('TODOS'),
    cargarTodo: vi.fn().mockResolvedValue(undefined),
    cargarEjemplaresEnTaller: vi.fn().mockResolvedValue(undefined),
    irAPagina: vi.fn().mockResolvedValue(undefined),
    buscarPrestamoActivoParaDevolucion: buscarMock as (
      termino?: string,
    ) => Promise<PrestamoDetalladoDto[]>,
    obtenerPrecioLibroEstimado: vi.fn().mockReturnValue({ precio: 450, origen: 'REFERENCIA' }),
    renovarPrestamo: renovarMock as (prestamoId: string) => Promise<PrestamoDetalladoDto>,
    validarLectorMostrador: vi.fn(),
    mensajeDeError: vi.fn().mockReturnValue('Error inesperado'),
    obtenerMontoMultaPrestamo: vi.fn().mockReturnValue(0),
  };
}

describe('MostradorPageComponent (renovación en mostrador)', () => {
  const buscarPrestamoActivoParaDevolucion = vi.fn();
  const renovarPrestamo = vi.fn();
  const addToast = vi.fn();
  let fixture: ComponentFixture<MostradorPageComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (selector: string): string =>
    (el().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const botonPorTexto = (nombre: string): HTMLButtonElement => {
    const encontrado = [...el().querySelectorAll('button')].find((b) =>
      b.textContent?.includes(nombre),
    );
    if (!encontrado) {
      throw new Error(`No existe el botón ${nombre}`);
    }
    return encontrado;
  };

  async function abrirDevolucionConPrestamo(prestamo: PrestamoDetalladoDto): Promise<void> {
    buscarPrestamoActivoParaDevolucion.mockResolvedValue([prestamo]);
    fixture = TestBed.createComponent(MostradorPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    botonPorTexto('Devoluciones').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    buscarPrestamoActivoParaDevolucion.mockReset();
    renovarPrestamo.mockReset();
    addToast.mockReset();

    TestBed.configureTestingModule({
      imports: [MostradorPageComponent],
      providers: [
        MessageService,
        {
          provide: MostradorCirculacionService,
          useValue: crearStubMostrador(buscarPrestamoActivoParaDevolucion, renovarPrestamo),
        },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              id: 'b1',
              nombre: 'Rosa',
              apellidos: 'Méndez',
            }),
          },
        },
      ],
    });
    vi.spyOn(TestBed.inject(MessageService), 'add').mockImplementation(addToast);
  });

  it('marca al lector aceptado sin red como pendiente de validación', async () => {
    const lectorPendiente: LectorValidadoMostrador = {
      id: '20260001',
      matriculaOIdentificador: '20260001',
      nombre: 'Lector',
      apellidos: 'pendiente de validación',
      nombreCompleto: 'Lector pendiente de validación',
      iniciales: 'PV',
      email: '',
      carreraOArea: 'Se validará al sincronizar',
      fotografiaUrl: null,
      rol: 'LECTOR',
      estado: 'ACTIVO',
      limiteLibros: 3,
      diasPrestamo: 14,
      conMora: false,
      montoMora: 0,
      credencialActiva: true,
      identificadorOriginal: '20260001',
      prestamosVigentes: [],
      historialDevueltos: [],
      pendienteValidacion: true,
    };
    const mostrador = TestBed.inject(MostradorCirculacionService);
    vi.mocked(mostrador.validarLectorMostrador).mockResolvedValue(lectorPendiente);
    fixture = TestBed.createComponent(MostradorPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const input = el().querySelector<HTMLInputElement>('input[placeholder^="Ej. 20260001"]');
    input!.value = '20260001';
    input!.dispatchEvent(new Event('input'));
    botonPorTexto('Validar').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el().textContent).toContain('PENDIENTE DE VALIDACIÓN');
    expect(el().textContent).not.toContain('ACTIVO / SOLVENTE');
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        detail: expect.stringContaining('al sincronizar'),
      }),
    );
  });

  it('deshabilita Renovar Plazo fuera de ventana y muestra la fecha de habilitación', async () => {
    await abrirDevolucionConPrestamo(
      crearPrestamo({
        id: 'p-fuera',
        estatusVigencia: 'EN_TIEMPO',
        diasRestantes: 8,
        renovacionesDisponibles: 1,
        renovacionesUsadas: 0,
        puedeRenovarse: false,
        fechaHabilitacionRenovacion: '2026-11-29T18:00:00.000Z',
        lector: {
          id: 'u1',
          nombreCompleto: 'Ana Ruiz',
          matriculaOIdentificador: '20260001',
          email: 'ana@ejemplo.test',
          carreraOArea: 'Ingeniería',
        },
      }),
    );

    const boton = el().querySelector<HTMLButtonElement>('[data-testid="btn-renovar-mostrador"]');
    expect(boton?.disabled).toBe(true);
    expect(texto('[data-testid="motivo-no-renovable-mostrador"]')).toBe(
      'Disponible a partir del 29/11/2026',
    );
  });

  it('deshabilita Renovar Plazo cuando ya se consumió la única renovación', async () => {
    await abrirDevolucionConPrestamo(
      crearPrestamo({
        id: 'p-usado',
        estatusVigencia: 'EN_TIEMPO',
        diasRestantes: 2,
        renovacionesDisponibles: 0,
        renovacionesUsadas: 1,
        puedeRenovarse: false,
        lector: {
          id: 'u1',
          nombreCompleto: 'Ana Ruiz',
          matriculaOIdentificador: '20260001',
          email: 'ana@ejemplo.test',
          carreraOArea: 'Ingeniería',
        },
      }),
    );

    const boton = el().querySelector<HTMLButtonElement>('[data-testid="btn-renovar-mostrador"]');
    expect(boton?.disabled).toBe(true);
    expect(texto('[data-testid="motivo-no-renovable-mostrador"]')).toBe(
      'Ya utilizaste tu única renovación',
    );
  });

  it('habilita Renovar Plazo en ventana, ejecuta renovarPrestamo y actualiza el estado', async () => {
    const inicial = crearPrestamo({
      id: 'p-activo',
      estatusVigencia: 'POR_VENCER',
      diasRestantes: 2,
      renovacionesDisponibles: 1,
      renovacionesUsadas: 0,
      puedeRenovarse: true,
      lector: {
        id: 'u1',
        nombreCompleto: 'Ana Ruiz',
        matriculaOIdentificador: '20260001',
        email: 'ana@ejemplo.test',
        carreraOArea: 'Ingeniería',
      },
    });
    const renovado = crearPrestamo({
      ...inicial,
      estatusVigencia: 'EN_TIEMPO',
      diasRestantes: 16,
      renovacionesDisponibles: 0,
      renovacionesUsadas: 1,
      puedeRenovarse: false,
      motivoNoRenovable: 'Ya utilizaste tu única renovación',
    });
    renovarPrestamo.mockResolvedValue(renovado);

    await abrirDevolucionConPrestamo(inicial);

    const boton = el().querySelector<HTMLButtonElement>('[data-testid="btn-renovar-mostrador"]');
    expect(boton?.disabled).toBe(false);
    expect(el().querySelector('[data-testid="motivo-no-renovable-mostrador"]')).toBeNull();

    boton?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(renovarPrestamo).toHaveBeenCalledWith('p-activo');
    expect(boton?.disabled).toBe(true);
    expect(texto('[data-testid="motivo-no-renovable-mostrador"]')).toBe(
      'Ya utilizaste tu única renovación',
    );
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        detail: expect.stringContaining('Ya se utilizó su única renovación'),
      }),
    );
  });
});
