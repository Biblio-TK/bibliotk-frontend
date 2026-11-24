import { TestBed } from '@angular/core/testing';
import { AvailabilityBadgeComponent } from './availability-badge.component';

describe('AvailabilityBadgeComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AvailabilityBadgeComponent],
    }).compileComponents();
  });

  it('muestra "Disponible ahora" en verde cuando hay copias físicas disponibles', () => {
    const fixture = TestBed.createComponent(AvailabilityBadgeComponent);
    fixture.componentRef.setInput('availableCopies', 3);
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(badge.textContent).toContain('Disponible ahora');
    expect(badge.textContent).toContain('3 copias');
    expect(badge.className).toContain('bg-emerald-50');
    expect(badge.className).toContain('text-emerald-700');
    expect(badge.getAttribute('data-availability-state')).toBe('available');
  });

  it('muestra "Agotado / En préstamo" en ámbar cuando hay copias prestadas y 0 disponibles', () => {
    const fixture = TestBed.createComponent(AvailabilityBadgeComponent);
    fixture.componentRef.setInput('availableCopies', 0);
    fixture.componentRef.setInput('loanedCopies', 2);
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(badge.textContent).toContain('Agotado / En préstamo');
    expect(badge.className).toContain('bg-amber-50');
    expect(badge.className).toContain('text-amber-800');
    expect(badge.getAttribute('data-availability-state')).toBe('loaned');
  });

  it('muestra "Agotado / En préstamo" en rojo cuando no hay copias disponibles ni prestadas', () => {
    const fixture = TestBed.createComponent(AvailabilityBadgeComponent);
    fixture.componentRef.setInput('availableCopies', 0);
    fixture.componentRef.setInput('loanedCopies', 0);
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(badge.textContent).toContain('Agotado / En préstamo');
    expect(badge.className).toContain('bg-rose-50');
    expect(badge.className).toContain('text-rose-700');
    expect(badge.getAttribute('data-availability-state')).toBe('out-of-stock');
  });

  it('muestra "Disponible ahora" con indicador Digital para libros digitales', () => {
    const fixture = TestBed.createComponent(AvailabilityBadgeComponent);
    fixture.componentRef.setInput('availableCopies', 0);
    fixture.componentRef.setInput('formato', 'DIGITAL');
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(badge.textContent).toContain('Disponible ahora');
    expect(badge.textContent).toContain('Digital');
    expect(badge.className).toContain('bg-emerald-50');
  });
});
