import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Api } from '../../core/api/api';
import { AuthService } from '../../core/auth/auth.service';
import { AdminDashboardComponent } from '../admin/admin-dashboard.component';
import { AdminMultasPageComponent } from './admin-multas-page.component';
import { MultasPanelComponent } from './multas-panel.component';

describe('avisos de multas', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MessageService,
        { provide: Api, useValue: { invoke: () => new Promise(() => undefined) } },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ rol: 'ADMIN', nombre: 'A', apellidos: 'B' }),
            logout: vi.fn(),
          },
        },
      ],
    });
  });

  const toasts = (componente: unknown): number => {
    const fixture = TestBed.createComponent(componente as typeof MultasPanelComponent);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelectorAll('p-toast').length;
  };

  it('el panel no duplica el toast del contenedor', () => {
    expect(toasts(MultasPanelComponent)).toBe(0);
  });

  it('la página de multas del admin muestra un toast', () => {
    expect(toasts(AdminMultasPageComponent)).toBe(1);
  });

  it('el panel del admin muestra los avisos de tarifas', () => {
    expect(toasts(AdminDashboardComponent)).toBe(1);
  });
});
