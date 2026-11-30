import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../../../core/api/api';
import { listarUsuarios } from '../../../../core/api/fn/usuarios/listar-usuarios';
import { dictaminarUsuario } from '../../../../core/api/fn/usuarios/dictaminar-usuario';
import { AuthService } from '../../../../core/auth/auth.service';
import { crearUsuario } from '../../testing/usuarios.fixture';
import { DictamenDialogComponent } from './dictamen-dialog.component';

describe('DictamenDialogComponent', () => {
  const invoke = vi.fn();
  const add = vi.fn();
  let fixture: ComponentFixture<DictamenDialogComponent>;

  const todo = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const boton = (nombre: string): HTMLButtonElement => {
    const encontrado = [...document.body.querySelectorAll('button')].find((b) =>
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

  async function abrir(accion: 'APROBAR' | 'RECHAZAR'): Promise<void> {
    fixture.componentRef.setInput('usuario', crearUsuario());
    fixture.componentRef.setInput('accion', accion);
    await estabilizar();
  }

  beforeEach(() => {
    invoke.mockReset();
    add.mockReset();
    invoke.mockImplementation((fn: unknown) =>
      fn === listarUsuarios
        ? Promise.resolve({
            data: [crearUsuario()],
            meta: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
          })
        : Promise.resolve({
            usuario: crearUsuario({ estado: 'ACTIVO' }),
            credencialQr: { id: 'qr' },
          }),
    );
    TestBed.configureTestingModule({
      imports: [DictamenDialogComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'personal-1' }) } },
      ],
    });
    vi.spyOn(TestBed.inject(MessageService), 'add').mockImplementation(add);
    fixture = TestBed.createComponent(DictamenDialogComponent);
  });

  afterEach(() => fixture.destroy());

  it('aprueba sin motivo, avisa la emisión del QR y emite resuelto', async () => {
    const resuelto = vi.fn();
    fixture.componentInstance.resuelto.subscribe(resuelto);
    await abrir('APROBAR');

    expect(todo()).toContain('Claudia Méndez Ruiz');
    boton('Confirmar aprobación').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(dictaminarUsuario, {
      id: 'u-solicitud',
      body: { nuevoEstado: 'ACTIVO', aprobadoPorId: 'personal-1' },
    });
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(resuelto).toHaveBeenCalledTimes(1);
  });

  it('avisa que reactivar emite una credencial nueva', async () => {
    fixture.componentRef.setInput('usuario', crearUsuario({ estado: 'SUSPENDIDO' }));
    fixture.componentRef.setInput('accion', 'REACTIVAR');
    await estabilizar();

    expect(todo()).toContain('nueva credencial QR');
    expect(todo()).toContain('reimprimir');
  });

  it('exige motivo para rechazar y muestra el contador', async () => {
    await abrir('RECHAZAR');

    expect(boton('Confirmar rechazo').disabled).toBe(true);
    const campo = document.body.querySelector<HTMLTextAreaElement>('textarea[aria-label="Motivo"]');
    if (!campo) {
      throw new Error('No existe el campo de motivo');
    }
    campo.value = 'Fotografía ilegible';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(todo()).toContain('19/1000');
    expect(boton('Confirmar rechazo').disabled).toBe(false);
  });

  it('muestra el error del backend y no emite resuelto', async () => {
    const resuelto = vi.fn();
    fixture.componentInstance.resuelto.subscribe(resuelto);
    const base = invoke.getMockImplementation();
    invoke.mockImplementation((fn: unknown, params?: unknown) =>
      fn === dictaminarUsuario
        ? Promise.reject({ status: 409, error: { message: 'Ya fue dictaminada.' } })
        : base?.(fn, params),
    );
    const fallido = vi.fn();
    fixture.componentInstance.fallido.subscribe(fallido);
    await abrir('APROBAR');

    boton('Confirmar aprobación').click();
    await estabilizar();

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'Ya fue dictaminada.' }),
    );
    expect(resuelto).not.toHaveBeenCalled();
    expect(fallido).toHaveBeenCalledTimes(1);
  });
});
