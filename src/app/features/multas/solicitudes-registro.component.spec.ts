import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { dictaminarUsuario } from '../../core/api/fn/usuarios/dictaminar-usuario';
import { listarUsuarios } from '../../core/api/fn/usuarios/listar-usuarios';
import { AuthService } from '../../core/auth/auth.service';
import { crearUsuario } from '../usuarios/testing/usuarios.fixture';
import { SolicitudesRegistroComponent } from './solicitudes-registro.component';

describe('SolicitudesRegistroComponent', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<SolicitudesRegistroComponent>;
  let dictamenFalla = false;
  let solicitudes = [
    crearUsuario(),
    crearUsuario({
      id: 'u2',
      nombre: 'Eduardo',
      apellidos: 'Rivas',
      fotografiaUrl: 'https://ejemplo.test/rota.jpg',
    }),
  ];

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const todo = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const boton = (nombre: string, raiz: ParentNode = document.body): HTMLButtonElement => {
    const encontrado = [...raiz.querySelectorAll('button')].find(
      (b) =>
        (b.textContent ?? '').replace(/\s+/g, ' ').includes(nombre) ||
        b.getAttribute('aria-label')?.includes(nombre),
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

  beforeEach(async () => {
    solicitudes = [
      crearUsuario(),
      crearUsuario({
        id: 'u2',
        nombre: 'Eduardo',
        apellidos: 'Rivas',
        fotografiaUrl: 'https://ejemplo.test/rota.jpg',
      }),
    ];
    invoke.mockReset();
    dictamenFalla = false;
    invoke.mockImplementation((fn: unknown) =>
      fn === listarUsuarios
        ? Promise.resolve({
            data: solicitudes,
            meta: { page: 1, limit: 10, totalItems: solicitudes.length, totalPages: 1 },
          })
        : fn === dictaminarUsuario && dictamenFalla
          ? Promise.reject({ status: 404, error: { message: 'No se encontró la cuenta.' } })
          : Promise.resolve({
              usuario: crearUsuario({ estado: 'ACTIVO' }),
              credencialQr: { id: 'qr' },
            }).then((respuesta) => {
              solicitudes = solicitudes.slice(1);
              return respuesta;
            }),
    );
    TestBed.configureTestingModule({
      imports: [SolicitudesRegistroComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'personal-1' }) } },
      ],
    });
    fixture = TestBed.createComponent(SolicitudesRegistroComponent);
    await estabilizar();
  });

  afterEach(() => fixture.destroy());

  it('lista las solicitudes pendientes con sus datos', () => {
    const fila = (el().querySelector('tbody tr')?.textContent ?? '').replace(/\s+/g, ' ');

    expect(invoke).toHaveBeenCalledWith(listarUsuarios, {
      page: 1,
      limit: 10,
      estado: 'PENDIENTE',
      search: undefined,
    });
    expect(fila).toContain('Claudia Méndez Ruiz');
    expect(fila).toContain('20269001');
    expect(fila).toContain('Ingeniería en Software');
    expect(fila).toContain('claudia@ejemplo.test');
    expect(fila).toContain('8711234567');
    expect(fila).toContain('Registro de cuenta');
  });

  it('muestra foto y datos al ver una solicitud, con iniciales si la foto falla', async () => {
    const fila = el().querySelectorAll('tbody tr')[1];
    boton('Ver solicitud', fila).click();
    await estabilizar();

    const foto = document.body.querySelector<HTMLImageElement>(
      'img[alt="Fotografía de Eduardo Rivas"]',
    );
    expect(foto).not.toBeNull();
    foto?.dispatchEvent(new Event('error'));
    await estabilizar();

    expect(document.body.querySelector('img[alt="Fotografía de Eduardo Rivas"]')).toBeNull();
    expect(todo()).toContain('ER');
  });

  it('aprueba, recarga la lista y avisa al contenedor', async () => {
    const cambio = vi.fn();
    fixture.componentInstance.cambio.subscribe(cambio);
    const fila = el().querySelector('tbody tr') as HTMLElement;

    boton('Aprobar', fila).click();
    await estabilizar();
    boton('Confirmar aprobación').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(dictaminarUsuario, {
      id: 'u-solicitud',
      body: { nuevoEstado: 'ACTIVO', aprobadoPorId: 'personal-1' },
    });
    expect(el().querySelectorAll('tbody tr')).toHaveLength(1);
    expect(cambio).toHaveBeenCalled();
  });

  it('si el dictamen falla cierra el diálogo y recarga la lista', async () => {
    dictamenFalla = true;
    boton('Aprobar', el().querySelector('tbody tr') as HTMLElement).click();
    await estabilizar();
    const antes = invoke.mock.calls.filter(([fn]) => fn === listarUsuarios).length;
    boton('Confirmar aprobación').click();
    await estabilizar();

    expect(document.body.textContent).not.toContain('Confirmar aprobación');
    expect(invoke.mock.calls.filter(([fn]) => fn === listarUsuarios).length).toBeGreaterThan(
      antes + 1,
    );
  });

  it('rechaza con motivo obligatorio', async () => {
    boton('Rechazar', el().querySelector('tbody tr') as HTMLElement).click();
    await estabilizar();

    expect(boton('Confirmar rechazo').disabled).toBe(true);
  });

  it('muestra el estado vacío', async () => {
    solicitudes = [];
    fixture.destroy();
    fixture = TestBed.createComponent(SolicitudesRegistroComponent);
    await estabilizar();

    expect(el().textContent).toContain('No hay solicitudes pendientes');
  });
});
