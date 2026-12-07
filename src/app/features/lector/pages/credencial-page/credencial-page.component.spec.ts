import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import type { MiCredencialDigitalResponseDto } from '../../../../core/api/models/mi-credencial-digital-response-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { CarnetPdfService } from '../../../usuarios/services/carnet-pdf.service';
import { CredencialPageComponent } from './credencial-page.component';

function crearCredencial(adeudo = 0): MiCredencialDigitalResponseDto {
  return {
    usuario: {
      apellidos: 'Ruiz',
      carreraOArea: 'Ingeniería',
      diasPrestamo: 14,
      email: 'ana@ejemplo.test',
      estado: 'ACTIVO',
      fotografiaUrl: null,
      id: 'u1',
      limiteLibros: 3,
      matriculaOIdentificador: '20260001',
      nombre: 'Ana',
    },
    credencialQr: {
      estaActiva: true,
      fechaEmision: '2026-11-01T00:00:00.000Z',
      fechaExpiracion: null,
      id: 'c1',
      qrTokenHash: 'token-de-prueba',
    },
    estadoCirculacion: {
      cupoMaximo: 3,
      ejemplaresEnPosesion: [],
      espaciosDisponibles: 3,
      montoMultasTotal: adeudo,
      prestamosActivos: 0,
      tieneMultasPendientes: adeudo > 0,
    },
  };
}

describe('CredencialPageComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<CredencialPageComponent>;

  const texto = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  async function montar(): Promise<void> {
    fixture = TestBed.createComponent(CredencialPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    invoke.mockReset();
    TestBed.configureTestingModule({
      imports: [CredencialPageComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: CarnetPdfService,
          useValue: { generarQrDataUrl: () => Promise.resolve('data:image/png;base64,AA==') },
        },
      ],
    });
  });

  it('imprime la credencial', async () => {
    invoke.mockResolvedValue(crearCredencial());
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    await montar();

    const boton = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Imprimir'),
    );
    boton?.click();

    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('muestra los términos de uso del carnet', async () => {
    invoke.mockResolvedValue(crearCredencial());
    await montar();

    expect(texto()).toContain('Credencial personal e intransferible.');
    expect(texto()).toContain('Su titular responde por el material prestado con ella.');
    expect(texto()).toContain('Reporta su extravío de inmediato en biblioteca.');
    expect(texto()).toContain(
      'Fotografía y datos se usan solo para identificación y control de préstamos.',
    );
  });

  it('indica el bloqueo por adeudo con su monto', async () => {
    invoke.mockResolvedValue(crearCredencial(1500));
    await montar();

    expect(texto()).toContain('Circulación bloqueada por adeudo');
    expect(texto()).toContain('$1,500.00');
    expect(texto()).not.toContain('Alumno activo / regular');
  });

  it('indica el bloqueo por préstamos vencidos aunque no haya multa', async () => {
    const credencial = crearCredencial();
    credencial.estadoCirculacion.ejemplaresEnPosesion = [
      {
        id: 'p1',
        titulo: 'Design Patterns',
        autor: 'Gamma',
        fechaPrestamo: '2026-11-01T00:00:00.000Z',
        fechaLimite: '2026-11-10T00:00:00.000Z',
        diasRestantes: -14,
        urgencia: 'VENCIDO',
      } as MiCredencialDigitalResponseDto['estadoCirculacion']['ejemplaresEnPosesion'][number],
    ];
    invoke.mockResolvedValue(credencial);
    await montar();

    expect(texto()).toContain('Circulación bloqueada por préstamos vencidos');
    expect(texto()).not.toContain('Alumno activo / regular');
  });

  it('no muestra kioscos, código de barras decorativo ni leyenda de actualización', async () => {
    invoke.mockResolvedValue(crearCredencial());
    await montar();

    const tarjeta = (fixture.nativeElement as HTMLElement).querySelector('#credencial-card-print');
    expect(texto()).not.toMatch(/kios[ck]|quiosco|autoservicio|terminales/i);
    expect(texto()).not.toContain('se actualiza periódicamente');
    expect(tarjeta?.querySelector('svg rect')).toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(tarjeta?.querySelector('img[alt*="QR"]')).not.toBeNull();
    });
  });

  it('no muestra bloqueo sin adeudo ni un ciclo escolar fijo', async () => {
    invoke.mockResolvedValue(crearCredencial());
    await montar();

    expect(texto()).not.toContain('Circulación bloqueada');
    expect(texto()).not.toContain('2026-II');
  });

  it('muestra la regla vigente de 1 renovación por préstamo y ventana de 3 días', async () => {
    invoke.mockResolvedValue(crearCredencial());
    await montar();

    expect(texto()).toContain('1 Renovación por préstamo');
    expect(texto()).toContain('últimos 3 días');
    expect(texto()).not.toContain('Hasta 2 Renovaciones');
  });

  it('muestra el motivo del backend cuando la cuenta no tiene acceso', async () => {
    invoke.mockRejectedValue({ status: 403, error: { message: 'La cuenta está PENDIENTE.' } });
    await montar();

    expect(texto()).toContain('La cuenta está PENDIENTE.');
  });
});
