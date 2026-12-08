import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { LectorNavbarComponent } from './lector-navbar.component';

describe('LectorNavbarComponent', () => {
  let fixture: ComponentFixture<LectorNavbarComponent>;
  const logout = vi.fn();
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    logout.mockReset();
    TestBed.configureTestingModule({
      imports: [LectorNavbarComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { currentUser: signal({ nombre: 'Ana', apellidos: 'Ruiz' }), logout },
        },
      ],
    });
    fixture = TestBed.createComponent(LectorNavbarComponent);
    fixture.componentRef.setInput('activa', 'PRESTAMOS');
    fixture.componentRef.setInput('prestamos', 2);
    fixture.detectChanges();
  });

  it('marca la pestaña activa y muestra el conteo', () => {
    const activa = el().querySelector('a[aria-current="page"]');

    expect(activa?.getAttribute('href')).toBe('/lector');
    expect(activa?.textContent).toContain('2');
  });

  it('muestra identidad y portal', () => {
    expect(el().textContent).toContain('Portal del Alumno');
    expect(el().textContent).toContain('Ana Ruiz');
    expect(el().textContent).toContain('AR');
  });

  it('busca en el catálogo', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const input = el().querySelector('input') as HTMLInputElement;
    input.value = ' patrones ';
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));

    expect(navigate).toHaveBeenCalledWith(['/catalogo'], { queryParams: { q: 'patrones' } });
  });

  it('permite cerrar sesión', () => {
    el().querySelector<HTMLButtonElement>('button[aria-label="Cerrar sesión"]')?.click();

    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('abre y cierra el menú móvil accesible y muestra la barra inferior', () => {
    const toggle = el().querySelector<HTMLButtonElement>(
      'button[aria-controls="lector-mobile-menu"]',
    );
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#lector-mobile-menu')).toBeNull();

    toggle?.click();
    fixture.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(el().querySelector('#lector-mobile-menu')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#lector-mobile-menu')).toBeNull();

    const bottomLinks = [
      ...el().querySelectorAll('nav[aria-label="Navegación inferior móvil"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(bottomLinks).toEqual(['/catalogo', '/lector/credencial', '/lector']);
  });
});
