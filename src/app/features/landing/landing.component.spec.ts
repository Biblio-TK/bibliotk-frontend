import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { LandingComponent } from './landing.component';

describe('LandingComponent (responsividad móvil y scroll-reveal)', () => {
  let fixture: ComponentFixture<LandingComponent>;
  let observerCallbacks: IntersectionObserverCallback[];
  let observerOptions: (IntersectionObserverInit | undefined)[];
  let observeCalls: Element[];
  let originalIntersectionObserver: typeof IntersectionObserver | undefined;
  let playSpy: ReturnType<typeof vi.spyOn>;
  let loadSpy: ReturnType<typeof vi.spyOn>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    observerCallbacks = [];
    observerOptions = [];
    observeCalls = [];
    originalIntersectionObserver = globalThis.IntersectionObserver;

    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds: readonly number[] = [];

      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        observerCallbacks.push(callback);
        observerOptions.push(options);
      }

      observe(target: Element): void {
        observeCalls.push(target);
      }

      unobserve(): void {
        // noop
      }

      disconnect(): void {
        // noop
      }

      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }

    globalThis.IntersectionObserver = MockIntersectionObserver;

    TestBed.configureTestingModule({
      imports: [LandingComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(null),
            getRedirectUrlForRole: () => '/lector',
          },
        },
        {
          provide: ThemeService,
          useValue: {
            theme: signal('light'),
            isDark: signal(false),
            toggleTheme: vi.fn(),
            setTheme: vi.fn(),
          },
        },
      ],
    });

    fixture = TestBed.createComponent(LandingComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    playSpy.mockRestore();
    loadSpy.mockRestore();
    if (originalIntersectionObserver) {
      globalThis.IntersectionObserver = originalIntersectionObserver;
    }
  });

  it('asigna [data-reveal] individual a cada tarjeta Bento y estadística con threshold bajo (0.05)', () => {
    const bentoGrid = el().querySelector('[data-count-up="cards"]');
    expect(bentoGrid?.hasAttribute('data-reveal')).toBe(false);
    expect(bentoGrid?.querySelectorAll('[data-reveal]')).toHaveLength(3);

    const parallaxStats = el().querySelectorAll('.parallax-window [data-reveal]');
    expect(parallaxStats).toHaveLength(4);

    const revealObserverOpt = observerOptions.find((opt) => opt?.threshold === 0.05);
    expect(revealObserverOpt).toEqual({ threshold: 0.05, rootMargin: '0px 0px -2% 0px' });
    expect(observeCalls.length).toBeGreaterThanOrEqual(8);

    const revealCallback = observerCallbacks[observerOptions.indexOf(revealObserverOpt)];
    const primeraBento = bentoGrid?.querySelector<HTMLElement>('[data-reveal]');
    expect(primeraBento).not.toBeNull();

    if (primeraBento && revealCallback) {
      revealCallback(
        [
          {
            isIntersecting: true,
            target: primeraBento,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      );
      expect(primeraBento.classList.contains('is-visible')).toBe(true);
    }
  });

  it('usa encabezados Bento con flex-wrap y evita comprimir 3 columnas a 640px en estadísticas', () => {
    const bentoHeaders = el().querySelectorAll('#servicios article > div > div:first-child');
    expect(bentoHeaders).toHaveLength(3);
    bentoHeaders.forEach((header) => {
      expect(header.classList.contains('flex-wrap')).toBe(true);
      expect(header.classList.contains('gap-2')).toBe(true);
    });

    expect(el().querySelector('.parallax-window .sm\\:grid-cols-3')).toBeNull();
    expect(el().querySelector('.parallax-window .md\\:grid-cols-3')).not.toBeNull();
  });

  it('aplica mix-blend-mode en el contenedor externo del video hero y centra el footer en móvil', () => {
    const mediaBlend = el().querySelector('.hero-media-blend');
    expect(mediaBlend?.classList.contains('is-day')).toBe(true);
    expect(el().querySelector('.hero-integrated-media.is-day')).toBeNull();

    const footerBar = el().querySelector('app-flying-books-closing footer > div');
    expect(footerBar?.classList.contains('text-center')).toBe(true);
    const footerLinks = footerBar?.querySelector('div');
    expect(footerLinks?.classList.contains('flex-wrap')).toBe(true);
    expect(footerLinks?.classList.contains('justify-center')).toBe(true);
  });
});
