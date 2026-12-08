import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { crearSolicitudAutoprestamo } from '../../core/api/fn/autoprestamo/crear-solicitud-autoprestamo';
import { previsualizarEjemplarPrestamo } from '../../core/api/fn/prestamos/previsualizar-ejemplar-prestamo';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import { obtenerMiCredencial } from '../../core/api/fn/usuarios/obtener-mi-credencial';
import type { MiCredencialDigitalResponseDto } from '../../core/api/models/mi-credencial-digital-response-dto';
import { AuthService } from '../../core/auth/auth.service';
import { AutoprestamoPageComponent, INACTIVIDAD_MS } from './autoprestamo-page.component';
import { crearEjemplarSolicitud, crearSolicitud, FOLIO } from './testing/solicitud.fixture';
import { CODIGO_PRESTADO, responderVistaPrevia } from './testing/vista-previa.fixture';
import { TicketPdfService } from './ticket-pdf.service';

function expediente(adeudo = 0): MiCredencialDigitalResponseDto {
  return {
    usuario: {
      apellidos: 'Morales',
      carreraOArea: 'Computación',
      diasPrestamo: 14,
      email: 'a@ejemplo.test',
      estado: 'ACTIVO',
      fotografiaUrl: null,
      id: 'u1',
      limiteLibros: 5,
      matriculaOIdentificador: '20210482',
      nombre: 'Alejandro',
    },
    credencialQr: {
      estaActiva: true,
      fechaEmision: '2026-11-01T00:00:00.000Z',
      fechaExpiracion: null,
      id: 'c1',
      qrTokenHash: 'token',
    },
    estadoCirculacion: {
      cupoMaximo: 5,
      ejemplaresEnPosesion: [],
      espaciosDisponibles: 3,
      montoMultasTotal: adeudo,
      prestamosActivos: 2,
      tieneMultasPendientes: adeudo > 0,
    },
  };
}

describe('AutoprestamoPageComponent', () => {
  const invoke = vi.fn();
  const logout = vi.fn();
  const descargar = vi.fn();
  let fixture: ComponentFixture<AutoprestamoPageComponent>;
  let datos = expediente();

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (): string => (el().textContent ?? '').replace(/\s+/g, ' ');
  const boton = (nombre: string): HTMLButtonElement => {
    const encontrado = [...el().querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').replace(/\s+/g, ' ').includes(nombre),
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
  const escanear = async (codigo: string): Promise<void> => {
    const campo = el().querySelector<HTMLInputElement>('input[aria-label="Código del libro"]');
    if (!campo) {
      throw new Error('No existe el campo de código');
    }
    campo.value = codigo;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    await estabilizar();
  };

  async function montar(): Promise<void> {
    fixture = TestBed.createComponent(AutoprestamoPageComponent);
    await estabilizar();
  }

  beforeEach(async () => {
    datos = expediente();
    invoke.mockReset();
    logout.mockReset();
    descargar.mockReset();
    invoke.mockImplementation(
      (fn: unknown, params?: { body?: { ejemplares: string[] }; codigo?: string }) => {
        if (fn === obtenerMiCredencial) {
          return Promise.resolve(datos);
        }
        if (fn === previsualizarEjemplarPrestamo) {
          return responderVistaPrevia(params?.codigo ?? '');
        }
        if (fn === crearSolicitudAutoprestamo) {
          return Promise.resolve(
            crearSolicitud({
              ejemplares: (params?.body?.ejemplares ?? []).map((codigo, i) =>
                crearEjemplarSolicitud({ id: `det-${i}`, codigoInventario: codigo }),
              ),
            }),
          );
        }
        return Promise.reject(new Error('inesperado'));
      },
    );
    TestBed.configureTestingModule({
      imports: [AutoprestamoPageComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              id: 'u1',
              nombre: 'Alejandro',
              apellidos: 'Morales',
              rol: 'LECTOR',
            }),
            logout,
          },
        },
        {
          provide: TicketPdfService,
          useValue: { qr: () => Promise.resolve('data:image/png;base64,AA=='), descargar },
        },
      ],
    });
    await montar();
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture.destroy();
  });

  it('valida la identidad y muestra el cupo', () => {
    expect(texto()).toContain('Alejandro Morales');
    expect(texto()).toContain('20210482');
    expect(texto()).toContain('2 de 5 en uso');
    expect(texto()).toContain('3 cupos disponibles');
    expect(texto()).toContain('Habilitado para préstamo');
  });

  it('bloquea el escaneo si el lector tiene adeudo', async () => {
    datos = expediente(60);
    fixture.destroy();
    await montar();

    expect(texto()).toContain('adeudo');
    expect(
      el().querySelector<HTMLInputElement>('input[aria-label="Código del libro"]')?.disabled,
    ).toBe(true);
  });

  it('arma la bandeja, permite quitar y muestra errores', async () => {
    await escanear('BTK-2026-777');
    expect(texto()).toContain('BTK-2026-777');
    expect(texto()).toContain('Bandeja: 1');

    await escanear('btk-2026-777');
    expect(texto()).toContain('Ese ejemplar ya está en tu bandeja.');

    boton('Quitar').click();
    await estabilizar();
    expect(texto()).toContain('Bandeja: 0');
  });

  it('muestra la vista previa verificada del libro en la bandeja', async () => {
    await escanear('BTK-2026-777');

    const item = el().querySelector('ul li');
    expect(item?.textContent).toContain('Introducción a los Algoritmos');
    expect(item?.textContent).toContain('Thomas H. Cormen, Charles E. Leiserson');
    expect(item?.textContent).toContain('005.13 COR');
    expect(item?.textContent).toContain('A-02 · 04');
    expect(item?.textContent).toContain('Disponible');
    expect(item?.querySelector('img')?.getAttribute('src')).toBe(
      'https://covers.example.test/algoritmos.jpg',
    );
  });

  it('no agrega a la bandeja un ejemplar no disponible y explica por qué', async () => {
    await escanear(CODIGO_PRESTADO);

    expect(el().querySelector('[role="alert"]')?.textContent).toContain('actualmente prestado');
    expect(texto()).toContain('Bandeja: 0');
  });

  it('genera la solicitud y muestra el ticket pendiente de autorización con folio y QR', async () => {
    await escanear('BTK-2026-777');
    boton('Finalizar y generar ticket').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(crearSolicitudAutoprestamo, {
      body: { ejemplares: ['BTK-2026-777'] },
    });
    expect(invoke).not.toHaveBeenCalledWith(registrarPrestamo, expect.anything());
    expect(texto()).toContain(FOLIO);
    expect(texto()).toContain('Introducción a los Algoritmos');
    expect(texto()).toContain('BTK-2026-777');
    const estado = el().querySelector('[data-testid="estado-ticket"]')?.textContent ?? '';
    expect(estado).toContain('Pendiente de autorización en mostrador');
    expect(estado).toContain('no es un préstamo válido hasta que el bibliotecario autorice');
    expect(texto()).not.toContain('Préstamo registrado');
    expect(el().querySelector('img[alt="QR del ticket de autopréstamo"]')).not.toBeNull();
  });

  it('imprime y descarga el ticket', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    await escanear('BTK-2026-777');
    boton('Finalizar y generar ticket').click();
    await estabilizar();

    boton('Imprimir').click();
    boton('Descargar PDF').click();
    await estabilizar();

    expect(print).toHaveBeenCalledTimes(1);
    expect(descargar).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('termina y cierra la sesión dejando el kiosco listo para el siguiente alumno', () => {
    boton('Terminar y cerrar sesión').click();

    expect(logout).toHaveBeenCalledWith('/lector/autoprestamo');
  });

  it('cierra la sesión tras la inactividad', () => {
    vi.useFakeTimers();
    document.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(INACTIVIDAD_MS - 1000);
    expect(logout).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2000);
    expect(logout).toHaveBeenCalledWith('/lector/autoprestamo');
  });

  it('sigue vigilando la inactividad aunque el lector salga de la página', () => {
    vi.useFakeTimers();
    document.dispatchEvent(new Event('pointerdown'));
    fixture.destroy();

    vi.advanceTimersByTime(INACTIVIDAD_MS + 1000);
    expect(logout).toHaveBeenCalledWith('/lector/autoprestamo');
  });

  it('si el servidor rechaza la solicitud lo explica y conserva la bandeja sin ticket', async () => {
    const base = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === crearSolicitudAutoprestamo
        ? Promise.reject({
            status: 409,
            error: { message: 'El ejemplar BTK-2026-ROTO no está disponible.' },
          })
        : base?.(fn, params),
    );
    await escanear('BTK-2026-777');
    await escanear('BTK-2026-ROTO');
    boton('Finalizar y generar ticket').click();
    await estabilizar();

    const aviso = el().querySelector('[data-testid="error-solicitud"]')?.textContent ?? '';
    expect(aviso).toContain('BTK-2026-ROTO no está disponible');
    expect(aviso).toContain('no te lleves los libros');
    expect(texto()).toContain('Bandeja: 2');
    expect(el().querySelector('[data-testid="estado-ticket"]')).toBeNull();
  });

  it('bloquea la bandeja mientras confirma', async () => {
    await escanear('BTK-2026-777');
    const base = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === crearSolicitudAutoprestamo ? new Promise(() => undefined) : base?.(fn, params),
    );
    boton('Finalizar y generar ticket').click();
    await estabilizar();

    expect(
      el().querySelector<HTMLInputElement>('input[aria-label="Código del libro"]')?.disabled,
    ).toBe(true);
    expect(boton('Quitar').disabled).toBe(true);
  });
});
