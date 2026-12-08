import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { autorizarSolicitudAutoprestamo } from '../../core/api/fn/autoprestamo/autorizar-solicitud-autoprestamo';
import { cancelarSolicitudAutoprestamo } from '../../core/api/fn/autoprestamo/cancelar-solicitud-autoprestamo';
import { listarSolicitudesAutoprestamoPendientes } from '../../core/api/fn/autoprestamo/listar-solicitudes-autoprestamo-pendientes';
import { registrarDevolucionPorId } from '../../core/api/fn/prestamos/registrar-devolucion-por-id';
import { registrarPrestamo } from '../../core/api/fn/prestamos/registrar-prestamo';
import type { SolicitudAutoprestamoDetalladaDto } from '../../core/api/models/solicitud-autoprestamo-detallada-dto';
import { crearPrestamo } from '../lector/testing/prestamos.fixture';
import {
  crearEjemplarSolicitud,
  crearSolicitud,
  FOLIO,
  SOLICITUD_ID,
} from './testing/solicitud.fixture';
import { codificarTicket } from './ticket-autoprestamo';
import { ValidarAutoprestamoComponent } from './validar-autoprestamo.component';

const solicitud = crearSolicitud({
  ejemplares: [
    crearEjemplarSolicitud(),
    crearEjemplarSolicitud({
      id: 'det-2',
      ejemplarId: 'ej-2',
      codigoInventario: 'BTK-2026-452',
      titulo: 'Estructuras de Datos en C++',
      isbn: '9780201633610',
    }),
  ],
});

describe('ValidarAutoprestamoComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<ValidarAutoprestamoComponent>;
  let pendientes: SolicitudAutoprestamoDetalladaDto[] = [solicitud];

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
  const escribir = async (etiqueta: string, valor: string, enter = true): Promise<void> => {
    const campo = el().querySelector<HTMLInputElement>(`input[aria-label="${etiqueta}"]`);
    if (!campo) {
      throw new Error(`No existe el campo ${etiqueta}`);
    }
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    if (enter) {
      campo.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    }
    await estabilizar();
  };
  const llamadasA = (fn: unknown): unknown[][] =>
    invoke.mock.calls.filter(([llamada]) => llamada === fn);
  const confirmarTodo = async (): Promise<void> => {
    await escribir('Código del libro que lleva', 'BTK-2026-101');
    await escribir('Código del libro que lleva', 'BTK-2026-452');
  };

  beforeEach(async () => {
    pendientes = [solicitud];
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown, params?: { folio?: string; matricula?: string }) => {
      if (fn === listarSolicitudesAutoprestamoPendientes) {
        const items = pendientes.filter(
          (s) =>
            (!params?.folio || s.folio === params.folio) &&
            (!params?.matricula || s.lector.matriculaOIdentificador === params.matricula),
        );
        return Promise.resolve({ items, total: items.length });
      }
      if (fn === autorizarSolicitudAutoprestamo) {
        return Promise.resolve({
          solicitud: { ...solicitud, estado: 'AUTORIZADA' },
          prestamos: [crearPrestamo({ id: 'p1' }), crearPrestamo({ id: 'p2' })],
        });
      }
      if (fn === cancelarSolicitudAutoprestamo) {
        return Promise.resolve({ ...solicitud, estado: 'CANCELADA' });
      }
      return Promise.reject(new Error('inesperado'));
    });
    TestBed.configureTestingModule({
      imports: [ValidarAutoprestamoComponent],
      providers: [MessageService, { provide: Api, useValue: { invoke } }],
    });
    fixture = TestBed.createComponent(ValidarAutoprestamoComponent);
    await estabilizar();
  });

  afterEach(() => fixture.destroy());

  it('carga la solicitud pendiente desde el QR del ticket', async () => {
    await escribir('Ticket o matrícula', codificarTicket(FOLIO));

    expect(llamadasA(listarSolicitudesAutoprestamoPendientes)[0][1]).toEqual({ folio: FOLIO });
    expect(texto()).toContain('Alejandro Morales');
    expect(texto()).toContain(FOLIO);
    expect(texto()).toContain('aún no hay préstamos');
    expect(fila('BTK-2026-101').textContent).toContain('Pendiente');
    expect(fila('BTK-2026-452').textContent).toContain('Pendiente');
  });

  it('carga la solicitud al escribir el folio a mano', async () => {
    await escribir('Ticket o matrícula', 'ap-a1b2c3d4');

    expect(llamadasA(listarSolicitudesAutoprestamoPendientes)[0][1]).toEqual({ folio: FOLIO });
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(2);
  });

  it('busca por matrícula y deja elegir si hay varias solicitudes', async () => {
    pendientes = [solicitud, crearSolicitud({ id: 'otra', folio: 'AP-00FF00FF' })];

    await escribir('Ticket o matrícula', '20210482');

    expect(llamadasA(listarSolicitudesAutoprestamoPendientes)[0][1]).toEqual({
      matricula: '20210482',
    });
    expect(texto()).toContain('Solicitudes de autopréstamo pendientes (2)');
    boton('Revisar solicitud').click();
    await estabilizar();
    expect(texto()).toContain(FOLIO);
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(2);
  });

  it('avisa si el folio ya no está pendiente', async () => {
    pendientes = [];

    await escribir('Ticket o matrícula', FOLIO);

    expect(texto()).toContain(`No hay ninguna solicitud pendiente con el folio ${FOLIO}`);
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(0);
  });

  it('rechaza un QR ajeno sin consultar', async () => {
    await escribir('Ticket o matrícula', 'QR-BIBLIOTK-20260001');

    expect(texto()).toContain('no es un ticket de autopréstamo');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('consulta las solicitudes pendientes reales sin depender de localStorage', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');

    boton('Ver solicitudes pendientes').click();
    await estabilizar();

    expect(llamadasA(listarSolicitudesAutoprestamoPendientes)).toEqual([
      [listarSolicitudesAutoprestamoPendientes, {}],
    ]);
    expect(texto()).toContain('Alejandro Morales');
    expect(texto()).toContain(`${FOLIO} · 2 libro(s)`);
    expect(getItem).not.toHaveBeenCalled();
    getItem.mockRestore();
  });

  it('marca coincidencias y libros no incluidos sin habilitar la salida', async () => {
    await escribir('Ticket o matrícula', FOLIO);

    await escribir('Código del libro que lleva', 'btk-2026-101');
    expect(fila('BTK-2026-101').textContent).toContain('Coincide');
    expect(texto()).not.toContain('Salida correcta');

    await escribir('Código del libro que lleva', 'BTK-2026-999');
    expect(fila('BTK-2026-999').textContent).toContain('No incluido');

    await escribir('Código del libro que lleva', 'BTK-2026-452');
    expect(texto()).not.toContain('Salida correcta');

    boton('Se queda', fila('BTK-2026-999')).click();
    await estabilizar();
    expect(texto()).toContain('Salida correcta');
  });

  it('valida un libro por ISBN con guiones usando el botón', async () => {
    await escribir('Ticket o matrícula', FOLIO);
    await escribir('Código del libro que lleva', '978-0262-03384-8', false);

    boton('Validar libro').click();
    await estabilizar();

    expect(fila('BTK-2026-101').textContent).toContain('Coincide');
    expect(
      el().querySelector<HTMLInputElement>('input[aria-label="Código del libro que lleva"]')?.value,
    ).toBe('');
  });

  it('autoriza la salida completa en backend sin enviar subconjunto', async () => {
    await escribir('Ticket o matrícula', FOLIO);
    boton('Confirmar ejemplar', fila('BTK-2026-101')).click();
    boton('Confirmar ejemplar', fila('BTK-2026-452')).click();
    await estabilizar();
    expect(llamadasA(autorizarSolicitudAutoprestamo)).toHaveLength(0);

    boton('Autorizar salida del alumno').click();
    await estabilizar();

    expect(llamadasA(autorizarSolicitudAutoprestamo)).toEqual([
      [autorizarSolicitudAutoprestamo, { id: SOLICITUD_ID, body: {} }],
    ]);
    expect(texto()).toContain('Salida autorizada: 2 préstamos registrados');
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(0);
  });

  it('retira un libro antes de autorizar y solo envía los confirmados, sin devoluciones', async () => {
    await escribir('Ticket o matrícula', FOLIO);
    await escribir('Código del libro que lleva', 'BTK-2026-101');

    boton('Retirar', fila('BTK-2026-452')).click();
    await estabilizar();
    expect(fila('BTK-2026-452').textContent).toContain('Retirado');
    expect(texto()).toContain('Salida correcta');

    boton('Autorizar salida del alumno').click();
    await estabilizar();

    expect(llamadasA(autorizarSolicitudAutoprestamo)).toEqual([
      [autorizarSolicitudAutoprestamo, { id: SOLICITUD_ID, body: { ejemplarIds: ['ej-1'] } }],
    ]);
    expect(llamadasA(registrarDevolucionPorId)).toHaveLength(0);
    expect(llamadasA(registrarPrestamo)).toHaveLength(0);
  });

  it('permite volver a incluir un libro retirado', async () => {
    await escribir('Ticket o matrícula', FOLIO);

    boton('Retirar', fila('BTK-2026-452')).click();
    await estabilizar();
    await escribir('Código del libro que lleva', 'BTK-2026-452');
    expect(texto()).toContain('se retiró de la solicitud');

    boton('Volver a incluir', fila('BTK-2026-452')).click();
    await estabilizar();
    expect(fila('BTK-2026-452').textContent).toContain('Pendiente');
  });

  it('no autoriza si todos los libros se retiraron', async () => {
    await escribir('Ticket o matrícula', FOLIO);

    boton('Retirar', fila('BTK-2026-101')).click();
    boton('Retirar', fila('BTK-2026-452')).click();
    await estabilizar();

    expect(texto()).not.toContain('Autorizar salida del alumno');
  });

  it('muestra el motivo si el backend rechaza la autorización y conserva la solicitud', async () => {
    const base = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === autorizarSolicitudAutoprestamo
        ? Promise.reject({
            status: 409,
            error: { message: `La solicitud ${FOLIO} ha expirado y no puede autorizarse.` },
          })
        : base?.(fn, params),
    );
    await escribir('Ticket o matrícula', FOLIO);
    await confirmarTodo();

    boton('Autorizar salida del alumno').click();
    await estabilizar();

    expect(texto()).toContain('ha expirado y no puede autorizarse');
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(2);
  });

  it('cancela la solicitud con motivo sin registrar préstamos ni devoluciones', async () => {
    await escribir('Ticket o matrícula', FOLIO);

    boton('Cancelar solicitud').click();
    await estabilizar();
    expect(llamadasA(cancelarSolicitudAutoprestamo)).toHaveLength(0);
    await escribir('Motivo de cancelación', '  El alumno ya no lleva el material  ', false);
    boton('Confirmar cancelación').click();
    await estabilizar();

    expect(llamadasA(cancelarSolicitudAutoprestamo)).toEqual([
      [
        cancelarSolicitudAutoprestamo,
        { id: SOLICITUD_ID, body: { motivo: 'El alumno ya no lleva el material' } },
      ],
    ]);
    expect(llamadasA(autorizarSolicitudAutoprestamo)).toHaveLength(0);
    expect(llamadasA(registrarDevolucionPorId)).toHaveLength(0);
    expect(texto()).toContain(`Solicitud ${FOLIO} cancelada`);
    expect(el().querySelectorAll('[data-testid="fila-validacion"]')).toHaveLength(0);
  });
});
