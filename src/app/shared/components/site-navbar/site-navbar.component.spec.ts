import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
});
