import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { crearSolicitudUsuario } from '../../../core/api/fn/usuarios/crear-solicitud-usuario';
import { RegistroSolicitudComponent } from './registro-solicitud.component';

describe('RegistroSolicitudComponent (RF-01)', () => {
  let fixture: ComponentFixture<RegistroSolicitudComponent>;
  const invoke = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    invoke.mockReset();

    await TestBed.configureTestingModule({
      imports: [RegistroSolicitudComponent],
      providers: [provideRouter([]), { provide: Api, useValue: { invoke } }],
    }).compileComponents();

    fixture = TestBed.createComponent(RegistroSolicitudComponent);
    fixture.detectChanges();
  });

  function llenarFormularioValido(): void {
    fixture.componentInstance['formulario'].setValue({
      matriculaOIdentificador: '20260999',
      nombre: 'Sofía',
      apellidos: 'Vargas Luna',
      email: 'sofia.vargas@bibliotk.utt.edu.mx',
      telefono: '8711234567',
      carreraOArea: 'Ingeniería en Software',
      direccion: 'Av. Universidad 123, Torreón',
      password: 'Password2026!',
      confirmPassword: 'Password2026!',
      aceptaPrivacidadYReglamento: true,
    });
  }

  it('bloquea el envío si falta aceptar el Aviso de Privacidad y Reglamento', async () => {
    llenarFormularioValido();
    fixture.componentInstance['formulario'].controls.aceptaPrivacidadYReglamento.setValue(false);

    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    expect(invoke).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Debes aceptar el Aviso de Privacidad');
  });

  it('envía POST /usuarios/solicitud y muestra confirmación en estado PENDIENTE', async () => {
    invoke.mockResolvedValue({
      id: 'usr-new-1',
      matriculaOIdentificador: '20260999',
      nombre: 'Sofía',
      apellidos: 'Vargas Luna',
      email: 'sofia.vargas@bibliotk.utt.edu.mx',
      estado: 'PENDIENTE',
      rol: 'LECTOR',
    });

    llenarFormularioValido();
    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    expect(invoke).toHaveBeenCalledWith(
      crearSolicitudUsuario,
      expect.objectContaining({
        body: expect.objectContaining({
          matriculaOIdentificador: '20260999',
          email: 'sofia.vargas@bibliotk.utt.edu.mx',
        }),
      }),
    );

    const confirmacion = el().querySelector('[data-testid="confirmacion-solicitud"]');
    expect(confirmacion).not.toBeNull();
    expect(confirmacion?.textContent).toContain('PENDIENTE');
    expect(confirmacion?.textContent).toContain('Sofía Vargas Luna');
  });

  it('muestra error claro ante conflicto 409 (matrícula o correo duplicado)', async () => {
    invoke.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { message: 'El correo electrónico ya está registrado.' },
      }),
    );

    llenarFormularioValido();
    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'El correo electrónico ya está registrado.',
    );
  });

  it('abre el modal legal con Aviso de Privacidad y Reglamento Interno', () => {
    fixture.componentInstance['abrirModalLegal']('PRIVACIDAD');
    fixture.detectChanges();
    expect(fixture.componentInstance['mostrarAvisoModal']()).toBe(true);
    expect(fixture.componentInstance['pestanaLegal']()).toBe('PRIVACIDAD');

    fixture.componentInstance['abrirModalLegal']('REGLAMENTO');
    fixture.detectChanges();
    expect(fixture.componentInstance['pestanaLegal']()).toBe('REGLAMENTO');
  });
});
