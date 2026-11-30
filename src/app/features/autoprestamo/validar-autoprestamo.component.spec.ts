import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { listarPrestamos } from '../../core/api/fn/prestamos/listar-prestamos';
import { obtenerPrestamoPorId } from '../../core/api/fn/prestamos/obtener-prestamo-por-id';
import { registrarDevolucionPorId } from '../../core/api/fn/prestamos/registrar-devolucion-por-id';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import type { PrestamoDetalladoDto } from '../../core/api/models/prestamo-detallado-dto';
import { crearPrestamo } from '../lector/testing/prestamos.fixture';
import { codificarTicket } from './ticket-autoprestamo';
import { ValidarAutoprestamoComponent } from './validar-autoprestamo.component';

const ID1 = '3f9a21c0-1111-4a2b-8c3d-000000000001';
const ID2 = '7b2e44d1-2222-4a2b-8c3d-000000000002';
const lector = {
  id: 'u1',
  nombreCompleto: 'Alejandro Morales',
  matriculaOIdentificador: '20210482',
  email: 'a@ejemplo.test',
  carreraOArea: null,
} as PrestamoDetalladoDto['lector'];

const prestamo = (id: string, codigo: string, titulo: string): PrestamoDetalladoDto =>
  crearPrestamo({
    id,
    lector,
    bibliotecarioSalidaId: null,
    fechaPrestamo: new Date().toISOString(),
    ejemplar: { ...crearPrestamo().ejemplar, codigoInventario: codigo, titulo },
  });

describe('ValidarAutoprestamoComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<ValidarAutoprestamoComponent>;
  const prestamos: Record<string, PrestamoDetalladoDto> = {
    [ID1]: prestamo(ID1, 'BTK-2026-101', 'Introducción a los Algoritmos'),
    [ID2]: prestamo(ID2, 'BTK-2026-452', 'Estructuras de Datos en C++'),
  };

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (): string => (el().textContent ?? '').replace(/\s+/g, ' ');
  const fila = (codigo: string): HTMLElement => {
    const encontrada = [...el().querySelectorAll('[data-testid="fila-validacion"]')].find((f) =>
      f.textContent?.includes(codigo),
    );
    if (!encontrada) {
      throw new Error(`No existe la fila ${codigo}`);
    }
    return encontrada as HTMLElement;
  };
  const boton = (nombre: string, raiz: ParentNode = el()): HTMLButtonElement => {
    const encontrado = [...raiz.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes(nombre),
    );
    if (!encontrado) {
      throw new Error(`No existe el botón ${nombre}`);
    }
    return encontrado;
  };
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const escribir = async (etiqueta: string, valor: string): Promise<void> => {
    const campo = el().querySelector<HTMLInputElement>(`input[aria-label="${etiqueta}"]`);
    if (!campo) {
      throw new Error(`No existe el campo ${etiqueta}`);
    }
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    await estabilizar();
  };
  const llamadasA = (fn: unknown): unknown[][] =>
    invoke.mock.calls.filter(([llamada]) => llamada === fn);

  beforeEach(async () => {
    invoke.mockReset();
    invoke.mockImplementation(
      (fn: unknown, params?: { id?: string; body?: { identificadorEjemplar: string } }) => {
        if (fn === obtenerPrestamoPorId) {
          return Promise.resolve(prestamos[params?.id ?? '']);
        }
        if (fn === listarPrestamos) {
          return Promise.resolve({
            items: [prestamos[ID1], { ...prestamos[ID2], bibliotecarioSalidaId: 'personal-1' }],
            meta: { page: 1, limit: 50, totalItems: 2, totalPages: 1 },
          });
        }
        if (fn === registrarPrestamo) {
          return Promise.resolve(
            prestamo(
              '9c1d0000-3333-4a2b-8c3d-000000000003',
              params?.body?.identificadorEjemplar ?? '',
              'Libro extra',
            ),
          );
        }
        if (fn === registrarDevolucionPorId) {
          return Promise.resolve({
            prestamo: { ...prestamos[ID2], estado: 'DEVUELTO' },
            multasGeneradas: [],
          });
        }
        return Promise.reject(new Error('inesperado'));
      },
    );
    TestBed.configureTestingModule({
      imports: [ValidarAutoprestamoComponent],
      providers: [MessageService, { provide: Api, useValue: { invoke } }],
    });
    fixture = TestBed.createComponent(ValidarAutoprestamoComponent);
    await estabilizar();
  });

  afterEach(() => fixture.destroy());

  it('carga el ticket desde su QR con el lector y sus libros', async () => {
    await escribir('Ticket o matrícula', codificarTicket([ID1, ID2]));

    expect(llamadasA(obtenerPrestamoPorId)).toHaveLength(2);
    expect(texto()).toContain('Alejandro Morales');
    expect(texto()).toContain('AP-3F9A21C0');
    expect(fila('BTK-2026-101').textContent).toContain('Pendiente');
  });

  it('busca por matrícula los autopréstamos de hoy', async () => {
    await escribir('Ticket o matrícula', '20210482');

    expect(llamadasA(listarPrestamos)[0][1]).toEqual(
      expect.objectContaining({ search: '20210482', estado: 'ACTIVO' }),
    );
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(1);
  });

  it('rechaza un QR ajeno sin consultar', async () => {
    await escribir('Ticket o matrícula', 'QR-BIBLIOTK-20260001');

    expect(texto()).toContain('no es un ticket de autopréstamo');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('marca coincidencias, sobrantes y la salida correcta', async () => {
    await escribir('Ticket o matrícula', codificarTicket([ID1, ID2]));

    await escribir('Código del libro que lleva', 'btk-2026-101');
    expect(fila('BTK-2026-101').textContent).toContain('Coincide');
    expect(texto()).not.toContain('Salida correcta');

    await escribir('Código del libro que lleva', 'BTK-2026-999');
    expect(fila('BTK-2026-999').textContent).toContain('No registrado');

    await escribir('Código del libro que lleva', 'BTK-2026-452');
    expect(texto()).not.toContain('Salida correcta');
  });

  it('limpia el campo del libro tras cada escaneo', async () => {
    await escribir('Ticket o matrícula', codificarTicket([ID1, ID2]));
    await escribir('Código del libro que lleva', 'BTK-2026-101');
    await escribir('Código del libro que lleva', 'BTK-2026-999');

    expect(
      el().querySelector<HTMLInputElement>('input[aria-label="Código del libro que lleva"]')?.value,
    ).toBe('');
  });

  it('registra un libro de más como préstamo normal', async () => {
    await escribir('Ticket o matrícula', codificarTicket([ID1]));
    await escribir('Código del libro que lleva', 'BTK-2026-999');

    boton('Registrar préstamo', fila('BTK-2026-999')).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(registrarPrestamo, {
      body: { identificadorUsuario: '20210482', identificadorEjemplar: 'BTK-2026-999' },
    });
    expect(fila('BTK-2026-999').textContent).toContain('Coincide');
  });

  it('no registra un sobrante escaneado por ISBN', async () => {
    await escribir('Ticket o matrícula', codificarTicket([ID1]));
    await escribir('Código del libro que lleva', '9780262033848');

    expect(boton('Registrar préstamo', fila('9780262033848')).disabled).toBe(true);
    expect(fila('9780262033848').textContent).toContain('Escanea el código de ejemplar');
  });

  it('devuelve un libro que no se lleva y confirma la salida', async () => {
    await escribir('Ticket o matrícula', codificarTicket([ID1, ID2]));
    await escribir('Código del libro que lleva', 'BTK-2026-101');

    boton('Devolver', fila('BTK-2026-452')).click();
    await estabilizar();
    expect(llamadasA(registrarDevolucionPorId)).toHaveLength(0);
    boton('Confirmar devolución', fila('BTK-2026-452')).click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(
      registrarDevolucionPorId,
      expect.objectContaining({
        id: ID2,
        body: expect.objectContaining({ devueltoConDanos: false }),
      }),
    );
    expect(fila('BTK-2026-452').textContent).toContain('Devuelto');
    expect(texto()).toContain('Salida correcta');
  });
});
