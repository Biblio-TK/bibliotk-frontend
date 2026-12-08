import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { actualizarConfiguracionMultas } from '../../core/api/fn/multas/actualizar-configuracion-multas';
import { listarConfiguracionMultas } from '../../core/api/fn/multas/listar-configuracion-multas';
import type { ParametroConfiguracionDto } from '../../core/api/models/parametro-configuracion-dto';
import { AuthService } from '../../core/auth/auth.service';
import { ConfiguracionTarifasComponent } from './configuracion-tarifas.component';

const parametro = (clave: string, valor: string): ParametroConfiguracionDto => ({
  actualizadoPorId: null,
  clave,
  descripcion: `Descripción de ${clave}`,
  tipoDato: 'NUMBER',
  updatedAt: '2026-11-03T15:33:44.397Z',
  valor,
});

describe('ConfiguracionTarifasComponent', () => {
  const invoke = vi.fn();
  const add = vi.fn();
  let fixture: ComponentFixture<ConfiguracionTarifasComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const estabilizar = async (): Promise<void> => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const boton = (nombre: string): HTMLButtonElement => {
    const encontrado = [...el().querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes(nombre),
    );
    if (!encontrado) {
      throw new Error(`No existe el botón ${nombre}`);
    }
    return encontrado;
  };

  async function montar(rol: 'ADMIN' | 'BIBLIOTECARIO'): Promise<void> {
    invoke.mockReset();
    add.mockReset();
    invoke.mockImplementation((fn: unknown) =>
      fn === listarConfiguracionMultas
        ? Promise.resolve([
            parametro('MONTO_MULTA_DIARIA', '15.00'),
            parametro('DIAS_PRESTAMO_DEFAULT', '14'),
            parametro('MAX_LIBROS_DEFAULT', '3'),
            parametro('MAX_RENOVACIONES', '2'),
          ])
        : Promise.resolve(parametro('MONTO_MULTA_DIARIA', '20.50')),
    );
    TestBed.configureTestingModule({
      imports: [ConfiguracionTarifasComponent],
      providers: [
        MessageService,
        { provide: Api, useValue: { invoke } },
        { provide: AuthService, useValue: { currentUser: signal({ rol }) } },
      ],
    });
    vi.spyOn(TestBed.inject(MessageService), 'add').mockImplementation(add);
    fixture = TestBed.createComponent(ConfiguracionTarifasComponent);
    await estabilizar();
  }

  it('muestra los cuatro parámetros reales', async () => {
    await montar('ADMIN');

    expect(invoke).toHaveBeenCalledWith(listarConfiguracionMultas, {});
    expect(el().textContent).toContain('MONTO_MULTA_DIARIA');
    expect(el().textContent).toContain('15.00');
    expect(el().textContent).toContain('MAX_RENOVACIONES');
  });

  it('el administrador edita y guarda una tarifa', async () => {
    await montar('ADMIN');

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar MONTO_MULTA_DIARIA"]')
      ?.click();
    await estabilizar();
    const campo = el().querySelector<HTMLInputElement>(
      'input[aria-label="Nuevo valor de MONTO_MULTA_DIARIA"]',
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }
    campo.value = ' 20.50 ';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
    boton('Guardar').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(actualizarConfiguracionMultas, {
      clave: 'MONTO_MULTA_DIARIA',
      body: { valor: '20.50' },
    });
    expect(el().textContent).toContain('20.50');
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('no envía un valor numérico inválido', async () => {
    await montar('ADMIN');

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar DIAS_PRESTAMO_DEFAULT"]')
      ?.click();
    await estabilizar();
    const campo = el().querySelector<HTMLInputElement>(
      'input[aria-label="Nuevo valor de DIAS_PRESTAMO_DEFAULT"]',
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }
    campo.value = '7.5';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(boton('Guardar').disabled).toBe(true);
  });

  it.each([
    ['MAX_RENOVACIONES', '0', false],
    ['DIAS_PRESTAMO_DEFAULT', '0', true],
  ])('valida %s = %s según las reglas del backend', async (clave, valor, deshabilitado) => {
    await montar('ADMIN');

    el().querySelector<HTMLButtonElement>(`button[aria-label="Editar ${clave}"]`)?.click();
    await estabilizar();
    const campo = el().querySelector<HTMLInputElement>(
      `input[aria-label="Nuevo valor de ${clave}"]`,
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(boton('Guardar').disabled).toBe(deshabilitado);
  });

  it('el bibliotecario solo consulta', async () => {
    await montar('BIBLIOTECARIO');

    expect(el().querySelector('button[aria-label^="Editar"]')).toBeNull();
    expect(el().textContent).toContain('Solo el administrador');
  });

  it('muestra título legible, unidad y fecha de actualización en cada tarjeta', async () => {
    await montar('BIBLIOTECARIO');

    const contenido = el().textContent ?? '';
    expect(contenido).toContain('Tarifa de multa diaria');
    expect(contenido).toContain('MXN / día');
    expect(contenido).toContain('Plazo estándar de préstamo');
    expect(contenido).toContain('días');
    expect(contenido).toContain('Límite de libros simultáneos');
    expect(contenido).toContain('libros');
    expect(contenido).toContain('Renovaciones permitidas');
    expect(contenido).toContain('renovaciones');
    expect(contenido).toContain('Actualizado:');
    expect(contenido).toContain('MONTO_MULTA_DIARIA');
  });

  it('muestra error de validación inline y cancela con Escape o Cancelar sin guardar', async () => {
    await montar('ADMIN');

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar DIAS_PRESTAMO_DEFAULT"]')
      ?.click();
    await estabilizar();

    const campo = el().querySelector<HTMLInputElement>(
      'input[aria-label="Nuevo valor de DIAS_PRESTAMO_DEFAULT"]',
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }

    campo.value = '7.5';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    const alerta = el().querySelector('[data-testid="error-parametro"]');
    expect(alerta?.getAttribute('role')).toBe('alert');
    expect(alerta?.textContent).toContain('entero mayor a 0');

    campo.value = '';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
    expect(el().querySelector('[data-testid="error-parametro"]')?.textContent).toContain(
      'Ingresa un valor antes de guardar.',
    );

    campo.value = '14';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
    expect(el().querySelector('[data-testid="error-parametro"]')).toBeNull();

    campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await estabilizar();
    expect(
      el().querySelector('input[aria-label="Nuevo valor de DIAS_PRESTAMO_DEFAULT"]'),
    ).toBeNull();

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar DIAS_PRESTAMO_DEFAULT"]')
      ?.click();
    await estabilizar();
    boton('Cancelar').click();
    await estabilizar();

    expect(
      el().querySelector('input[aria-label="Nuevo valor de DIAS_PRESTAMO_DEFAULT"]'),
    ).toBeNull();
    expect(invoke).not.toHaveBeenCalledWith(actualizarConfiguracionMultas, expect.anything());
  });

  it('muestra el rango permitido como ayuda y bloquea días > 31 guardando 31 correctamente', async () => {
    await montar('ADMIN');

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar DIAS_PRESTAMO_DEFAULT"]')
      ?.click();
    await estabilizar();

    expect(el().textContent).toContain('entre 1 y 31 días');

    const campo = el().querySelector<HTMLInputElement>(
      'input[aria-label="Nuevo valor de DIAS_PRESTAMO_DEFAULT"]',
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }

    campo.value = '32';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(boton('Guardar').disabled).toBe(true);
    expect(el().querySelector('[data-testid="error-parametro"]')?.textContent).toContain(
      'Máximo 31 días.',
    );

    campo.value = '31';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(boton('Guardar').disabled).toBe(false);
    expect(el().querySelector('[data-testid="error-parametro"]')).toBeNull();

    invoke.mockResolvedValueOnce(parametro('DIAS_PRESTAMO_DEFAULT', '31'));
    boton('Guardar').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(actualizarConfiguracionMultas, {
      clave: 'DIAS_PRESTAMO_DEFAULT',
      body: { valor: '31' },
    });
  });

  it('bloquea multa diaria > $100.00 o con más de 2 decimales y guarda $100 correctamente', async () => {
    await montar('ADMIN');

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar MONTO_MULTA_DIARIA"]')
      ?.click();
    await estabilizar();

    expect(el().textContent).toContain('$0.00 y $100.00 MXN');

    const campo = el().querySelector<HTMLInputElement>(
      'input[aria-label="Nuevo valor de MONTO_MULTA_DIARIA"]',
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }

    campo.value = '100.01';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(boton('Guardar').disabled).toBe(true);
    expect(el().querySelector('[data-testid="error-parametro"]')?.textContent).toContain(
      'La multa diaria no puede superar $100.00 MXN.',
    );

    campo.value = '100.001';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();
    expect(boton('Guardar').disabled).toBe(true);

    campo.value = '100';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(boton('Guardar').disabled).toBe(false);
    expect(el().querySelector('[data-testid="error-parametro"]')).toBeNull();

    invoke.mockResolvedValueOnce(parametro('MONTO_MULTA_DIARIA', '100'));
    boton('Guardar').click();
    await estabilizar();

    expect(invoke).toHaveBeenCalledWith(actualizarConfiguracionMultas, {
      clave: 'MONTO_MULTA_DIARIA',
      body: { valor: '100' },
    });
  });

  it('mantiene variantes dark en el input inline en estado válido e inválido', async () => {
    await montar('ADMIN');

    el()
      .querySelector<HTMLButtonElement>('button[aria-label="Editar MONTO_MULTA_DIARIA"]')
      ?.click();
    await estabilizar();

    const campo = el().querySelector<HTMLInputElement>(
      'input[aria-label="Nuevo valor de MONTO_MULTA_DIARIA"]',
    );
    if (!campo) {
      throw new Error('No existe el campo de edición');
    }

    expect(campo.classList.contains('dark:bg-slate-950')).toBe(true);
    expect(campo.classList.contains('dark:focus:bg-slate-900')).toBe(true);
    expect(campo.classList.contains('dark:text-slate-100')).toBe(true);
    expect(campo.classList.contains('dark:placeholder:text-slate-500')).toBe(true);

    campo.value = 'abc';
    campo.dispatchEvent(new Event('input'));
    await estabilizar();

    expect(campo.classList.contains('dark:bg-rose-950/20')).toBe(true);
    expect(campo.classList.contains('dark:border-rose-600')).toBe(true);
    expect(campo.classList.contains('dark:focus:bg-rose-950/30')).toBe(true);
    expect(campo.classList.contains('focus:bg-white')).toBe(false);
  });
});
