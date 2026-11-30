import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { ThemeService } from '../../core/theme/theme.service';
import { FlyingBooksClosingComponent } from '../../shared/components/flying-books-closing/flying-books-closing.component';
import { SpotlightDirective } from '../../shared/directives/spotlight.directive';

interface HeadlineWord {
  readonly text: string;
  readonly tone: 'ink' | 'accent' | 'muted';
}

interface StatCounter {
  readonly key: 'loans' | 'rooms' | 'bases' | 'readers';
  readonly target: number;
  readonly group: 'hero' | 'cards';
}

/** Curva de desaceleración exponencial (ease-out-expo) para contadores. */
const easeOutExpo = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink, ButtonModule, Ripple, SpotlightDirective, FlyingBooksClosingComponent],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.reveal-ready]': 'revealReady()',
  },
})
export class LandingComponent implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly themeService = inject(ThemeService);

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('heroVideo');
  private readonly narrativeRef = viewChild<ElementRef<HTMLElement>>('narrativeSection');
  private readonly heroRef = viewChild<ElementRef<HTMLElement>>('heroSection');
  private readonly tiltRef = viewChild<ElementRef<HTMLElement>>('tiltFrame');

  private dropletTimer = 0;

  protected readonly isScrolled = signal(false);
  protected readonly isMounted = signal(false);
  protected readonly revealReady = signal(false);
  protected readonly reducedMotion = signal(false);

  /** Video del Hero: Día (`/hero-robot-dia.mp4`) y Noche (`/video-hero-noche-true.mp4`). */
  protected readonly heroVideoSrc = computed(() =>
    this.themeService.isDark() ? '/video-hero-noche-true.mp4' : '/hero-robot-dia.mp4',
  );

  private readonly syncHeroVideoEffect = effect(() => {
    const src = this.heroVideoSrc();
    const video = this.videoRef()?.nativeElement;
    if (!video || !src) {
      return;
    }
    queueMicrotask(() => {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.load();
      video.play().catch(() => undefined);
    });
  });

  /** Titular dividido palabra por palabra para la entrada acuosa especular. */
  protected readonly headline: readonly HeadlineWord[] = [
    { text: 'Reúne', tone: 'ink' },
    { text: 'tu', tone: 'ink' },
    { text: 'investigación,', tone: 'accent' },
    { text: 'lecturas', tone: 'ink' },
    { text: 'y', tone: 'ink' },
    { text: 'proyectos', tone: 'ink' },
    { text: 'en', tone: 'muted' },
    { text: 'un', tone: 'muted' },
    { text: 'solo', tone: 'muted' },
    { text: 'lugar.', tone: 'muted' },
  ];

  /** Frase narrativa con iluminación progresiva ligada al scroll. */
  protected readonly narrativeWords: readonly HeadlineWord[] = [
    { text: '“Hacemos', tone: 'ink' },
    { text: 'que', tone: 'ink' },
    { text: 'sea', tone: 'ink' },
    { text: 'simple', tone: 'accent' },
    { text: 'gestionar', tone: 'ink' },
    { text: 'préstamos,', tone: 'ink' },
    { text: 'ubicar', tone: 'ink' },
    { text: 'ejemplares', tone: 'accent' },
    { text: 'y', tone: 'ink' },
    { text: 'mantener', tone: 'ink' },
    { text: 'tu', tone: 'ink' },
    { text: 'investigación', tone: 'accent' },
    { text: 'alineada', tone: 'ink' },
    { text: '—', tone: 'muted' },
    { text: 'sin', tone: 'accent' },
    { text: 'fricción.”', tone: 'accent' },
  ];

  private readonly narrativeProgress = signal(0);
  protected readonly litWords = computed(() =>
    Math.round(this.narrativeProgress() * this.narrativeWords.length),
  );
  protected readonly narrativeBeamX = computed(
    () => `${Math.round(14 + this.narrativeProgress() * 72)}%`,
  );
  protected readonly narrativeBeamY = computed(
    () => `${Math.round(36 + Math.sin(this.narrativeProgress() * Math.PI) * 28)}%`,
  );

  private readonly stats: readonly StatCounter[] = [
    { key: 'loans', target: 120, group: 'cards' },
    { key: 'rooms', target: 32, group: 'cards' },
    { key: 'bases', target: 48, group: 'cards' },
    { key: 'readers', target: 15400, group: 'hero' },
  ];
  protected readonly counters = signal<Record<StatCounter['key'], number>>({
    loans: 120,
    rooms: 32,
    bases: 48,
    readers: 15400,
  });
  protected readonly readersLabel = computed(() => this.counters().readers.toLocaleString('es-MX'));

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') {
      return;
    }

    this.reducedMotion.set(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setTimeout(() => this.isMounted.set(true), 60);

    this.startHeroVideo();
    this.setupScrollReveal();
    this.setupScrollEffects();
    this.setupHeroTilt();
  }

  /** Reacción elástica de gota en gravedad cero al tocar o pulsar la Navbar con el cursor. */
  protected onNavDropletTouch(event: PointerEvent, mode: 'hover' | 'click'): void {
    if (this.reducedMotion()) {
      return;
    }
    const navEl = event.currentTarget;
    if (!(navEl instanceof HTMLElement)) {
      return;
    }
    const cls = mode === 'click' ? 'is-droplet-click' : 'is-droplet-hover';
    navEl.classList.remove('is-droplet-hover', 'is-droplet-click');
    void navEl.offsetWidth;
    navEl.classList.add(cls);
    window.clearTimeout(this.dropletTimer);
    this.dropletTimer = window.setTimeout(() => {
      navEl.classList.remove('is-droplet-hover', 'is-droplet-click');
    }, 700);
  }

  private startHeroVideo(): void {
    const video = this.videoRef()?.nativeElement;
    if (!video) {
      return;
    }
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;

    video.play().catch(() => {
      const onFirstInteraction = (): void => {
        this.videoRef()
          ?.nativeElement.play()
          .catch(() => undefined);
      };
      window.addEventListener('click', onFirstInteraction, { once: true, passive: true });
      window.addEventListener('scroll', onFirstInteraction, { once: true, passive: true });
      window.addEventListener('touchstart', onFirstInteraction, { once: true, passive: true });
    });

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(([entry]) => {
        const currentVideo = this.videoRef()?.nativeElement;
        if (!currentVideo) {
          return;
        }
        if (entry?.isIntersecting) {
          currentVideo.play().catch(() => undefined);
        } else {
          currentVideo.pause();
        }
      });
      io.observe(video);
      this.destroyRef.onDestroy(() => io.disconnect());
    }
  }

  /** Revela bloques marcados con [data-reveal] y dispara contadores. */
  private setupScrollReveal(): void {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const targets = this.host.nativeElement.querySelectorAll<HTMLElement>(
      '[data-reveal], [data-count-up]',
    );
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          const el = entry.target as HTMLElement;
          el.classList.add('is-visible');
          const group = el.dataset['countUp'];
          if (group) {
            this.runCounters(group);
          }
          io.unobserve(el);
        }
      },
      { threshold: 0.16, rootMargin: '0px 0px -6% 0px' },
    );
    targets.forEach((t) => io.observe(t));
    this.revealReady.set(true);
    this.destroyRef.onDestroy(() => io.disconnect());
  }

  private readonly startedGroups = new Set<string>();
  private runCounters(group: string): void {
    if (this.startedGroups.has(group) || this.reducedMotion()) {
      return;
    }
    this.startedGroups.add(group);
    const keys = this.stats.filter((s) => s.group === group);
    const duration = 1600;
    const start = performance.now();
    const tick = (now: number): void => {
      const p = easeOutExpo(Math.min((now - start) / duration, 1));
      const next = { ...this.counters() };
      for (const s of keys) {
        next[s.key] = Math.round(s.target * p);
      }
      this.counters.set(next);
      if (p < 1) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  }

  /** Navbar compacta + iluminación de la narrativa ligada al scroll. */
  private setupScrollEffects(): void {
    let frame = 0;
    const update = (): void => {
      frame = 0;
      this.isScrolled.set(window.scrollY > 24);

      const section = this.narrativeRef()?.nativeElement;
      if (section) {
        if (this.reducedMotion()) {
          this.narrativeProgress.set(1);
          return;
        }
        const rect = section.getBoundingClientRect();
        const vh = window.innerHeight;
        const raw = (vh * 0.9 - rect.top) / (vh * 0.9 - vh * 0.38 + rect.height * 0.45);
        this.narrativeProgress.set(Math.min(Math.max(raw, 0), 1));
      }
    };
    const onScroll = (): void => {
      if (!frame) {
        frame = requestAnimationFrame(update);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    });
  }

  /** Paralaje suave 3D para la animación integrada del robot en el Hero. */
  private setupHeroTilt(): void {
    const hero = this.heroRef()?.nativeElement;
    const tilt = this.tiltRef()?.nativeElement;
    if (!hero || !tilt || this.reducedMotion() || !window.matchMedia('(pointer: fine)').matches) {
      return;
    }
    let frame = 0;
    let lastEvent: PointerEvent | null = null;

    const apply = (): void => {
      frame = 0;
      if (!lastEvent) {
        return;
      }
      const t = tilt.getBoundingClientRect();
      const dx = (lastEvent.clientX - (t.left + t.width / 2)) / (t.width / 2);
      const dy = (lastEvent.clientY - (t.top + t.height / 2)) / (t.height / 2);
      const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
      tilt.style.setProperty('--ry', `${clamp(dx) * 3.5}deg`);
      tilt.style.setProperty('--rx', `${clamp(dy) * -2.8}deg`);
    };

    const onMove = (e: PointerEvent): void => {
      lastEvent = e;
      if (!frame) {
        frame = requestAnimationFrame(apply);
      }
    };
    const onLeave = (): void => {
      tilt.style.setProperty('--rx', '0deg');
      tilt.style.setProperty('--ry', '0deg');
    };

    hero.addEventListener('pointermove', onMove, { passive: true });
    hero.addEventListener('pointerleave', onLeave, { passive: true });
    this.destroyRef.onDestroy(() => {
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(frame);
    });
  }
}
