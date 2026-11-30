import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../../../core/api/api';
import { crearSolicitudUsuario } from '../../../core/api/fn/usuarios/crear-solicitud-usuario';
import { RegistroComponent } from './registro.component';

describe('RegistroComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<RegistroComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const escribir = (id: string, valor: string): void => {
    const campo = el().querySelector<HTMLInputElement>(`#${id}`);
    if (!campo) {
      throw new Error(`No existe el campo ${id}`);
    }
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const enviar = async (): Promise<void> => {
    el().querySelector('form')?.dispatchEvent(new Event('submit'));
    await estabilizar();
  };
  const llenarObligatorios = (): void => {
    escribir('nombre', ' Claudia ');
    escribir('apellidos', 'Méndez Ruiz');
    escribir('matricula', '20269001');
    escribir('email', 'claudia@ejemplo.test');
    escribir('password', 'ClaveSegura1');
    escribir('confirmacion', 'ClaveSegura1');
  };

  beforeEach(async () => {
    invoke.mockReset();
    invoke.mockResolvedValue({ id: 'nuevo', estado: 'PENDIENTE' });
    TestBed.configureTestingModule({
      imports: [RegistroComponent],
      providers: [provideRouter([]), { provide: Api, useValue: { invoke } }],
    });
    fixture = TestBed.createComponent(RegistroComponent);
    await estabilizar();
  });

  it('envía la solicitud con los datos recortados y sin opcionales vacíos', async () => {
    llenarObligatorios();
    await enviar();

    expect(invoke).toHaveBeenCalledWith(crearSolicitudUsuario, {
      body: {
        nombre: 'Claudia',
        apellidos: 'Méndez Ruiz',
        matriculaOIdentificador: '20269001',
        email: 'claudia@ejemplo.test',
        password: 'ClaveSegura1',
      },
    });
    expect(el().textContent).toContain('Solicitud enviada');
    expect(el().textContent).toContain('cuando biblioteca la apruebe');
  });

  it('incluye los opcionales cuando se llenan', async () => {
    llenarObligatorios();
    escribir('carrera', 'Ingeniería en Software');
    escribir('telefono', '8711234567');
    escribir('foto', 'https://ejemplo.test/foto.jpg');
    await enviar();

    expect(invoke).toHaveBeenCalledWith(
      crearSolicitudUsuario,
      expect.objectContaining({
        body: expect.objectContaining({
          carreraOArea: 'Ingeniería en Software',
          telefono: '8711234567',
          fotografiaUrl: 'https://ejemplo.test/foto.jpg',
        }),
      }),
    );
  });

  it('no envía si las contraseñas no coinciden o son cortas', async () => {
    llenarObligatorios();
    escribir('confirmacion', 'OtraClave1');
    await enviar();
    expect(el().textContent).toContain('Las contraseñas no coinciden');

    escribir('password', 'corta');
    escribir('confirmacion', 'corta');
    await enviar();
    expect(el().textContent).toContain('al menos 8 caracteres');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('muestra el conflicto del backend y conserva lo escrito', async () => {
    invoke.mockRejectedValueOnce({
      status: 409,
      error: { message: 'Ya existe una cuenta o solicitud con la matrícula 20269001.' },
    });
    llenarObligatorios();
    await enviar();

    expect(el().textContent).toContain(
      'Ya existe una cuenta o solicitud con la matrícula 20269001.',
    );
    expect(el().querySelector<HTMLInputElement>('#nombre')?.value).toBe(' Claudia ');
    expect(el().textContent).not.toContain('Solicitud enviada');
  });

  it('enlaza de vuelta al inicio de sesión', () => {
    expect(el().querySelector('a[href="/login"]')).not.toBeNull();
  });
});
