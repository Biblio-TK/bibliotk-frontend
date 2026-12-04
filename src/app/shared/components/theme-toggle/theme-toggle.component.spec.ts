import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../../../core/theme/theme.service';
import { ThemeToggleComponent } from './theme-toggle.component';

describe('ThemeToggleComponent', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    });
    document.documentElement.removeAttribute('data-theme');
    TestBed.configureTestingModule({
      imports: [ThemeToggleComponent],
    });
    TestBed.inject(ThemeService).setTheme('light');
  });

  afterEach(() => {
    TestBed.inject(ThemeService).setTheme('light');
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-theme');
  });

  it('debe iniciar en modo claro con atributos ARIA accesibles', () => {
    const fixture = TestBed.createComponent(ThemeToggleComponent);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector(
      '[data-testid="theme-toggle"]',
    ) as HTMLButtonElement;
    expect(button).toBeTruthy();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a modo oscuro');
  });

  it('debe alternar a modo oscuro, actualizar data-theme y persistir en localStorage', () => {
    const fixture = TestBed.createComponent(ThemeToggleComponent);
    const themeService = TestBed.inject(ThemeService);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector(
      '[data-testid="theme-toggle"]',
    ) as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    expect(themeService.isDark()).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('bibliotk-theme')).toBe('dark');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a modo claro');
  });
});
