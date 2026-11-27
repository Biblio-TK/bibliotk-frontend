import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { obtenerMisPrestamos_1 as obtenerMisPrestamos } from '../../core/api/fn/prestamos/obtener-mis-prestamos-1';
import { AuthService } from '../../core/auth/auth.service';
import { crearPanel } from '../lector/testing/prestamos.fixture';
import { CatalogoComponent } from './catalogo.component';

interface UsuarioPrueba {
  id: string;
  nombre: string;
  rol: string;
  limiteLibros: number;
  diasPrestamo: number;
}

describe('CatalogoComponent: accesos del lector', () => {
  const invoke = vi.fn();
  let fixture: ComponentFixture<CatalogoComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function montar(rol: string | null): Promise<void> {
    const usuario: UsuarioPrueba | null = rol
      ? { id: 'u1', nombre: 'Ana', rol, limiteLibros: 5, diasPrestamo: 21 }
      : null;
    invoke.mockReset();
    invoke.mockImplementation((fn: unknown) =>
      fn === obtenerMisPrestamos
        ? Promise.resolve(crearPanel({ prestamosActivosCount: 2 }))
        : Promise.resolve({ data: [], meta: { page: 1, limit: 12, totalItems: 0, totalPages: 1 } }),
    );
    TestBed.configureTestingModule({
      imports: [CatalogoComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke } },
        {
          provide: AuthService,
          useValue: { currentUser: signal(usuario), isAuthenticated: signal(!!usuario) },
        },
      ],
    });
    fixture = TestBed.createComponent(CatalogoComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('muestra al lector su conteo real y sus condiciones', async () => {
    await montar('LECTOR');

    expect(el().querySelector('a[href="/lector"]')?.textContent).toContain('2');
    expect(el().textContent).toContain('5 libros simultáneos');
    expect(el().textContent).toContain('21 días naturales');
  });

  it.each([null, 'ADMIN', 'BIBLIOTECARIO'])('no consulta préstamos de lector (%s)', async (rol) => {
    await montar(rol);

    expect(invoke).not.toHaveBeenCalledWith(obtenerMisPrestamos);
    expect(el().textContent).not.toContain('7 días naturales');
  });

  it('ofrece los accesos del lector en móvil', async () => {
    await montar('LECTOR');

    const enlaces = [
      ...el().querySelectorAll('nav[aria-label="Accesos móviles del lector"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/catalogo', '/lector/credencial', '/lector']);
  });

  it('enlaza la guía del estudiante a la credencial', async () => {
    await montar('LECTOR');

    const guia = [...el().querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Guía del Estudiante'),
    );
    expect(guia?.getAttribute('href')).toBe('/lector/credencial');
  });

  it('abre y cierra el menú hamburguesa móvil con atributos ARIA y cierra al seleccionar opción', async () => {
    await montar('LECTOR');

    const toggle = el().querySelector<HTMLButtonElement>(
      'button[aria-controls="catalogo-mobile-menu"]',
    );
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#catalogo-mobile-menu')).toBeNull();

    toggle?.click();
    fixture.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    const menu = el().querySelector('#catalogo-mobile-menu');
    expect(menu).not.toBeNull();

    const link = menu?.querySelector<HTMLAnchorElement>('a[href="/lector/credencial"]');
    expect(link).not.toBeNull();
    link?.click();
    fixture.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#catalogo-mobile-menu')).toBeNull();
  });

  it('renderiza la barra inferior móvil con acceso a catálogo, credencial QR y préstamos', async () => {
    await montar(null);

    const bottomLinks = [
      ...el().querySelectorAll('nav[aria-label="Navegación inferior móvil"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(bottomLinks).toEqual(['/catalogo', '/lector/credencial', '/lector']);
  });
});
