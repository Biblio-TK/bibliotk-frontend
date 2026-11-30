import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { condonarMulta } from '../../core/api/fn/multas/condonar-multa';
import { listarMultas } from '../../core/api/fn/multas/listar-multas';
import { pagarMultaEfectivo } from '../../core/api/fn/multas/pagar-multa-efectivo';
import { registrarSancionMaterial } from '../../core/api/fn/multas/registrar-sancion-material';
import { sincronizarRetrasosMultas } from '../../core/api/fn/multas/sincronizar-retrasos-multas';
import { listarUsuarios } from '../../core/api/fn/usuarios/listar-usuarios';
import { listarPrestamos } from '../../core/api/fn/prestamos/listar-prestamos';
import { crearPrestamo } from '../lector/testing/prestamos.fixture';
import { AuthService } from '../../core/auth/auth.service';
import { MultasPanelComponent } from './multas-panel.component';
import { GestionMultasService } from './services/gestion-multas.service';
import { crearMultaAdmin, paginaMultas } from './testing/multas.fixture';

describe('MultasPanelComponent', () => {
  const invoke = vi.fn();
  const add = vi.fn();
  let fixture: ComponentFixture<MultasPanelComponent>;
  let textoInicial = '';

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (selector = ':scope'): string =>
    (el().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const todo = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const boton = (nombre: string, raiz: ParentNode = document.body): HTMLButtonElement => {
    const encontrado = [...raiz.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').replace(/\s+/g, ' ').includes(nombre),
    );
    if (!encontrado) {
      throw new Error(`No existe el botón ${nombre}`);
    }
    return encontrado;
  };
  const escribir = (selector: string, valor: string): void => {
    const campo = document.body.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    if (!campo) {
      throw new Error(`No existe el campo ${selector}`);
    }
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
    fixture.detectChanges();
  };

  const pendientes = [
    crearMultaAdmin(),
    crearMultaAdmin({
      id: 'm2',
      usuarioId: 'u2',
      motivo: 'DANO_MATERIAL',
      monto: 250,
      diasRetraso: 0,
      prestamo: { ...crearMultaAdmin().prestamo, estado: 'DEVUELTO' },
    }),
  ];

  beforeEach(async () => {
    invoke.mockReset();
    add.mockReset();
    invoke.mockImplementation((fn: unknown, params?: { estado?: string }) => {
      if (fn === listarMultas) {
        return Promise.resolve(
          paginaMultas(params?.estado === 'PENDIENTE' ? pendientes : [], 1, 1, 2),
        );
      }
      if (fn === listarUsuarios) {
        return Promise.resolve({
          data: [],
          meta: { page: 1, limit: 1, totalItems: 3, totalPages: 3 },
        });
      }
      if (fn === listarPrestamos) {
        return Promise.resolve({ items: [crearPrestamo()], meta: {} });
      }
      if (fn === sincronizarRetrasosMultas) {
        return Promise.resolve({
          fechaEjecucion: '2026-11-29T18:00:00.000Z',
          multasActualizadas: 1,
          multasCreadas: 2,
          prestamosMarcadosVencidos: 2,
          prestamosVencidosProcesados: 3,
          tarifaDiariaAplicada: 15,
        });
      }
      return Promise.resolve(crearMultaAdmin());
    });
    TestBed.configureTestingModule({
      imports: [MultasPanelComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'personal-1' }) } },
      ],
    });
    vi.spyOn(TestBed.inject(MessageService), 'add').mockImplementation(add);
    const servicio = TestBed.inject(GestionMultasService);
    servicio.vista.set('PADRON');
    servicio.motivo.set(null);
    servicio.busqueda.set('');
    servicio.pagina.set(1);
    fixture = TestBed.createComponent(MultasPanelComponent);
    await estabilizar();
    textoInicial = todo();
    boton('Padrón de Multas e Infracciones', el()).click();
    await estabilizar();
  });

  afterEach(() => fixture.destroy());

  it('abre en Solicitudes de registro con el título y la tarjeta del diseño', () => {
    expect(textoInicial).toContain('Aprobaciones y Multas Reglamentarias');
    expect(textoInicial).toContain('Solicitudes de registro');
    expect(texto('[data-testid="tarjeta-solicitudes"]')).toContain('Solicitudes en espera');
    expect(texto('[data-testid="tarjeta-solicitudes"]')).toContain('3 registros por aprobar');
  });

  it('usa singular con una sola solicitud', async () => {
    const original = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === listarUsuarios
        ? Promise.resolve({ data: [], meta: { page: 1, limit: 1, totalItems: 1, totalPages: 1 } })
        : original?.(fn, params),
    );
    fixture.destroy();
    fixture = TestBed.createComponent(MultasPanelComponent);
    await estabilizar();

    expect(texto('[data-testid="tarjeta-solicitudes"]')).toContain('1 registro por aprobar');
  });

  it('muestra las tres tarjetas con datos reales', () => {
    expect(texto('[data-testid="tarjeta-adeudos"]')).toContain('$310.00');
    expect(texto('[data-testid="tarjeta-adeudos"]')).toContain('2 usuarios con saldo pendiente');
    expect(texto('[data-testid="tarjeta-recaudado"]')).toContain('$0.00');
    expect(todo()).not.toMatch(/pasarela|Solicitudes de Préstamo Especial/i);
  });

  it('lista cada multa con su causa, material, monto y estado del préstamo', () => {
    const filas = [...el().querySelectorAll('tbody tr')].map((f) =>
      (f.textContent ?? '').replace(/\s+/g, ' '),
    );

    expect(filas[0]).toContain('Juan Pérez');
    expect(filas[0]).toContain('20230118');
    expect(filas[0]).toContain('Retraso (6 días)');
    expect(filas[0]).toContain('Cálculo Integral Multivariable');
    expect(filas[0]).toContain('QA 303 .C35');
    expect(filas[0]).toContain('$60.00 MXN');
    expect(filas[0]).toContain('Vencido');
    expect(filas[1]).toContain('Material dañado');
    expect(filas[1]).toContain('Devuelto');
    expect(texto('[data-testid="paginacion"]')).toContain('Mostrando 1 - 2 de 2');
  });

  it('filtra por causa y busca con Enter', async () => {
    boton('Material Dañado', el()).click();
    await estabilizar();
    escribir('input[aria-label="Buscar multas"]', 'Pérez');
    el()
      .querySelector('input[aria-label="Buscar multas"]')
      ?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    await estabilizar();

    expect(invoke).toHaveBeenLastCalledWith(listarMultas, {
      page: 1,
      limit: 10,
      estado: 'PENDIENTE',
      motivo: 'DANO_MATERIAL',
      busqueda: 'Pérez',
    });
  });

  it('cobra en caja con folio opcional', async () => {
    boton('Cobrar en Caja', el()).click();
    await estabilizar();
    escribir('input[aria-label="Folio del recibo"]', 'REC-9');
    boton('Confirmar cobro').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(pagarMultaEfectivo, {
      id: 'm1',
      body: { folioReciboEfectivo: 'REC-9' },
    });
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('exige 10 caracteres para condonar y muestra el contador', async () => {
    boton('Condonar', el()).click();
    await estabilizar();
    escribir('textarea[aria-label="Justificación"]', 'Muy corta');
    await estabilizar();

    expect(boton('Confirmar condonación').disabled).toBe(true);
    expect(todo()).toContain('9/500');

    escribir('textarea[aria-label="Justificación"]', 'Beca institucional vigente');
    await estabilizar();
    boton('Confirmar condonación').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(condonarMulta, {
      id: 'm1',
      body: { justificacionCondonacion: 'Beca institucional vigente' },
    });
  });

  it('muestra el error del backend si la acción se rechaza', async () => {
    invoke.mockImplementationOnce(() =>
      Promise.reject({ status: 409, error: { message: 'La multa ya fue pagada.' } }),
    );
    boton('Cobrar en Caja', el()).click();
    await estabilizar();
    boton('Confirmar cobro').click();
    await estabilizar();

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'La multa ya fue pagada.' }),
    );
  });

  it('el historial no ofrece cobrar ni condonar', async () => {
    boton('Historial de Pagos y Condonaciones', el()).click();
    await estabilizar();

    expect(el().textContent).not.toContain('Cobrar en Caja');
    expect(invoke).toHaveBeenLastCalledWith(
      listarMultas,
      expect.objectContaining({ estado: 'PAGADA_EFECTIVO' }),
    );
  });

  it('registra una sanción por daño buscando el préstamo', async () => {
    boton('Registrar Multa Manual', el()).click();
    await estabilizar();
    boton('Sanción por daño o pérdida').click();
    await estabilizar();
    escribir('input[aria-label="Buscar préstamo"]', 'Gamma');
    boton('Buscar préstamo').click();
    await estabilizar();
    boton('Design Patterns').click();
    await estabilizar();

    expect(boton('Registrar sanción').disabled).toBe(true);
    escribir('input[aria-label="Monto"]', '250');
    escribir('textarea[aria-label="Detalles"]', 'Hojas desprendidas');
    await estabilizar();
    boton('Registrar sanción').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(registrarSancionMaterial, {
      body: {
        prestamoId: 'p1',
        motivo: 'DANO_MATERIAL',
        monto: 250,
        detallesAdicionales: 'Hojas desprendidas',
      },
    });
  });

  it('avisa y bloquea si el préstamo devuelto ya tuvo una multa', async () => {
    invoke.mockImplementation((fn: unknown, params?: { estado?: string; usuarioId?: string }) => {
      if (fn === listarPrestamos) {
        return Promise.resolve({
          items: [
            crearPrestamo({
              id: 'p1',
              estado: 'DEVUELTO',
              lector: { id: 'u1' } as ReturnType<typeof crearPrestamo>['lector'],
            }),
          ],
          meta: {},
        });
      }
      if (fn === listarMultas) {
        return Promise.resolve(
          params?.usuarioId
            ? paginaMultas([
                crearMultaAdmin({ prestamoId: 'p1', motivo: 'DANO_MATERIAL', monto: 500 }),
              ])
            : paginaMultas([]),
        );
      }
      return Promise.resolve(crearMultaAdmin());
    });
    boton('Registrar Multa Manual', el()).click();
    await estabilizar();
    boton('Sanción por daño o pérdida').click();
    await estabilizar();
    boton('Buscar préstamo').click();
    await estabilizar();
    boton('Design Patterns').click();
    await estabilizar();
    escribir('input[aria-label="Monto"]', '250');
    await estabilizar();

    expect(todo()).toContain('Este préstamo ya fue devuelto y tuvo una multa');
    expect(todo()).toContain('$500.00');
    expect(boton('Registrar sanción').disabled).toBe(true);
    expect(invoke).not.toHaveBeenCalledWith(registrarSancionMaterial, expect.anything());
  });

  it('sincroniza retrasos y muestra el resultado', async () => {
    boton('Registrar Multa Manual', el()).click();
    await estabilizar();
    boton('Sincronizar retrasos').click();
    await estabilizar();
    boton('Ejecutar sincronización').click();
    await estabilizar();

    expect(todo()).toContain('2 multas creadas');
    expect(todo()).toContain('1 multa actualizada');
  });
});
