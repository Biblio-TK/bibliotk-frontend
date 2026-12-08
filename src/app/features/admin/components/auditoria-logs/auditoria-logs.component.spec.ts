import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Api } from '../../../../core/api/api';
import { consultarBitacoraAuditoria } from '../../../../core/api/fn/auditoria/consultar-bitacora-auditoria';
import { obtenerDetalleLogAuditoria } from '../../../../core/api/fn/auditoria/obtener-detalle-log-auditoria';
import type { LogAuditoriaDetalleDto } from '../../../../core/api/models/log-auditoria-detalle-dto';
import { AuditoriaLogsComponent } from './auditoria-logs.component';

const MOCK_LOG: LogAuditoriaDetalleDto = {
  id: 42,
  modulo: 'MULTAS',
  nivel: 'SEGURIDAD',
  accion: 'CONDONAR_MULTA',
  entidadAfectada: 'multas',
  entidadId: 'multa-uuid-1',
  usuarioId: 'user-admin-1',
  rolEnMomento: 'ADMIN',
  direccionIp: '10.0.0.12',
  userAgent: 'Mozilla/5.0 BiblioTK-AuditTest',
  detallesAdicionales: 'Condonación por justificante médico',
  datosAnteriores: { estado: 'PENDIENTE', monto: '75.00' },
  datosNuevos: { estado: 'CONDONADA', monto: '75.00' },
  createdAt: '2026-11-26T18:00:00.000Z',
  operador: {
    id: 'user-admin-1',
    nombre: 'Roberto',
    apellidos: 'Salazar',
    nombreCompleto: 'Roberto Salazar',
    email: 'admin@bibliotk.utt.edu.mx',
    matriculaOIdentificador: 'ADM-2026-001',
    rol: 'ADMIN',
  },
};

describe('AuditoriaLogsComponent (RF-17)', () => {
  let fixture: ComponentFixture<AuditoriaLogsComponent>;
  const invoke = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) => {
      if (fn === consultarBitacoraAuditoria) {
        return Promise.resolve({
          items: [MOCK_LOG],
          meta: {
            page: 1,
            limit: 15,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        });
      }
      if (fn === obtenerDetalleLogAuditoria) {
        return Promise.resolve(MOCK_LOG);
      }
      return Promise.resolve(null);
    });

    await TestBed.configureTestingModule({
      imports: [AuditoriaLogsComponent],
      providers: [{ provide: Api, useValue: { invoke } }],
    }).compileComponents();

    fixture = TestBed.createComponent(AuditoriaLogsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('consulta GET /auditoria/logs al iniciar y renderiza los eventos reales', () => {
    expect(invoke).toHaveBeenCalledWith(
      consultarBitacoraAuditoria,
      expect.objectContaining({ page: 1, limit: 15 }),
    );
    expect(el().textContent).toContain('MULTAS');
    expect(el().textContent).toContain('CONDONAR_MULTA');
    expect(el().textContent).toContain('Roberto Salazar');
    expect(el().textContent).toContain('10.0.0.12');
  });

  it('envía filtros de módulo, nivel, acción y rango de fechas al backend', async () => {
    invoke.mockClear();
    fixture.componentInstance['filtroModulo'].set('AUTH');
    fixture.componentInstance['filtroNivel'].set('CRITICO');
    fixture.componentInstance['filtroAccion'].set('LOGIN_FALLIDO');
    fixture.componentInstance['filtroFechaDesde'].set('2026-11-01');
    fixture.componentInstance['filtroFechaHasta'].set('2026-11-26');
    fixture.componentInstance['aplicarFiltros']();
    await fixture.whenStable();

    expect(invoke).toHaveBeenCalledWith(
      consultarBitacoraAuditoria,
      expect.objectContaining({
        page: 1,
        modulo: 'AUTH',
        nivel: 'CRITICO',
        accion: 'LOGIN_FALLIDO',
        fechaDesde: '2026-11-01T00:00:00.000Z',
        fechaHasta: '2026-11-26T23:59:59.999Z',
      }),
    );
  });

  it('consulta GET /auditoria/logs/:id y muestra datosAnteriores, datosNuevos, IP y User-Agent', async () => {
    await fixture.componentInstance.abrirDetalle(MOCK_LOG);
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(obtenerDetalleLogAuditoria, { id: 42 });
    expect(fixture.componentInstance['modalDetalleVisible']()).toBe(true);
    expect(fixture.componentInstance['detalleSeleccionado']()?.userAgent).toBe(
      'Mozilla/5.0 BiblioTK-AuditTest',
    );
    expect(fixture.componentInstance['formatearJson'](MOCK_LOG.datosAnteriores)).toContain(
      '"estado": "PENDIENTE"',
    );
    expect(fixture.componentInstance['formatearJson'](MOCK_LOG.datosNuevos)).toContain(
      '"estado": "CONDONADA"',
    );
  });
});
