import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { SiteNavbarComponent } from './site-navbar.component';

describe('SiteNavbarComponent', () => {
  let fixture: ComponentFixture<SiteNavbarComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function montar(activa: 'INICIO' | 'CATALOGO', rol: string | null): void {
    TestBed.configureTestingModule({
      imports: [SiteNavbarComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(rol ? { id: 'u1', rol } : null),
            getRedirectUrlForRole: (r: string) => (r === 'LECTOR' ? '/lector' : '/bibliotecario'),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SiteNavbarComponent);
    fixture.componentRef.setInput('activa', activa);
    fixture.detectChanges();
  }

  it('tiene los mismos enlaces que la landing y marca la página activa', () => {
    montar('CATALOGO', null);

    const enlaces = [...el().querySelectorAll('.nav-link')].map((a) => a.textContent?.trim());
    expect(enlaces).toEqual(['Inicio', 'Catálogo', 'Servicios', 'Investigación']);
    expect(el().querySelector('.nav-link.is-active')?.textContent).toContain('Catálogo');
    expect(el().querySelector('a[href="/#servicios"]')).not.toBeNull();
    expect(el().querySelector('a[href^="/login"]')?.textContent).toContain('Iniciar Sesión');
    expect(el().querySelector('button[aria-label*="modo"]')).not.toBeNull();
  });

  it('en la landing usa anclas de la misma página', () => {
    montar('INICIO', null);

    expect(el().querySelector('.nav-link.is-active')?.textContent).toContain('Inicio');
    expect(el().querySelector('a[href="#servicios"]')).not.toBeNull();
    expect(el().querySelector('a[href="#narrative"]')).not.toBeNull();
  });

  it('con sesión cambia Iniciar Sesión por Mi panel', () => {
    montar('CATALOGO', 'LECTOR');

    expect(el().querySelector('a[href="/lector"]')?.textContent).toContain('Mi panel');
    expect(el().querySelector('a[href^="/login"]')).toBeNull();
  });

  it('abre el menú móvil fuera de .liquid-droplet-dock y mantiene los 4 enlaces sin duplicar .nav-link', () => {
    montar('INICIO', null);

    expect(el().querySelector('[data-testid="menu-movil"]')).toBeNull();

    const btnMenu = el().querySelector<HTMLButtonElement>('[data-testid="btn-menu-movil"]');
    expect(btnMenu?.getAttribute('aria-expanded')).toBe('false');

    btnMenu?.click();
    fixture.detectChanges();

    const menuMovil = el().querySelector<HTMLElement>('[data-testid="menu-movil"]');
    expect(menuMovil).not.toBeNull();
    expect(btnMenu?.getAttribute('aria-expanded')).toBe('true');
    expect(el().querySelector('.liquid-droplet-dock [data-testid="menu-movil"]')).toBeNull();

    const enlacesMovil = [...(menuMovil?.querySelectorAll('.mobile-nav-link') ?? [])].map((a) =>
      a.textContent?.trim(),
    );
    expect(enlacesMovil).toEqual(['Inicio', 'Catálogo', 'Servicios', 'Investigación']);

    const enlacesDesktop = [...el().querySelectorAll('.nav-link')].map((a) =>
      a.textContent?.trim(),
    );
    expect(enlacesDesktop).toEqual(['Inicio', 'Catálogo', 'Servicios', 'Investigación']);
  });

  it('en CATALOGO el menú móvil usa rutas con fragmento hacia inicio y el botón de acceso evita salto de línea', () => {
    montar('CATALOGO', null);

    const btnLogin = el().querySelector<HTMLAnchorElement>('a[href^="/login"]');
    expect(btnLogin?.classList.contains('whitespace-nowrap')).toBe(true);

    el().querySelector<HTMLButtonElement>('[data-testid="btn-menu-movil"]')?.click();
    fixture.detectChanges();

    const menuMovil = el().querySelector('[data-testid="menu-movil"]');
    expect(menuMovil?.querySelector('a[href="/#servicios"]')).not.toBeNull();
    expect(menuMovil?.querySelector('a[href="/#narrative"]')).not.toBeNull();
  });

  it('cierra el menú móvil al hacer clic en un enlace, presionar Escape o navegar', async () => {
    montar('INICIO', null);
    const router = TestBed.inject(Router);
    const btnMenu = el().querySelector<HTMLButtonElement>('[data-testid="btn-menu-movil"]');

    btnMenu?.click();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="menu-movil"]')).not.toBeNull();

    el().querySelector<HTMLAnchorElement>('[data-testid="menu-movil"] a')?.click();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="menu-movil"]')).toBeNull();

    btnMenu?.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="menu-movil"]')).toBeNull();

    btnMenu?.click();
    fixture.detectChanges();
    await router.navigateByUrl('/catalogo').catch(() => undefined);
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="menu-movil"]')).toBeNull();
  });
});
