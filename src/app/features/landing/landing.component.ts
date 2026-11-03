import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';

interface HeadlineWord {
  readonly text: string;
  readonly tone: 'ink' | 'accent' | 'muted';
}

interface NarrativeWord {
  readonly text: string;
  readonly accent: boolean;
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
  imports: [RouterLink, ButtonModule, Ripple],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.reveal-ready]': 'revealReady()' },
})
export class LandingComponent implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('heroVideo');
  private readonly narrativeRef = viewChild<ElementRef<HTMLElement>>('narrativeSection');
  private readonly heroRef = viewChild<ElementRef<HTMLElement>>('heroSection');
  private readonly tiltRef = viewChild<ElementRef<HTMLElement>>('tiltFrame');

  protected readonly currentYear = new Date().getFullYear();
  protected readonly isScrolled = signal(false);
  protected readonly isMounted = signal(false);
  protected readonly revealReady = signal(false);
  protected readonly reducedMotion = signal(false);

  /** Titular dividido palabra por palabra para la entrada "enfoque de tinta". */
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

  /** Frase narrativa que se ilumina conforme avanza el scroll. */
  protected readonly narrativeWords: readonly NarrativeWord[] = [
    ...'“Hacemos que sea simple gestionar préstamos, reservar salas y mantener tu investigación alineada'
      .split(' ')
      .map((text) => ({ text, accent: false })),
    { text: '—', accent: true },
    { text: 'sin', accent: true },
    { text: 'fricción.”', accent: true },
  ];

  /** Fuentes y convenios mencionados en el catálogo (marquesina). */
  protected readonly sources: readonly string[] = [
    'Scopus',
    'IEEE Xplore',
    'SpringerLink',
    'ScienceDirect',
    'CONRICYT',
    'Repositorio de Tesis UTT',
  ];

  private readonly narrativeProgress = signal(0);
  protected readonly litWords = computed(() =>
    Math.round(this.narrativeProgress() * this.narrativeWords.length),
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

    // Revelación escénica del Hero al montar
    setTimeout(() => this.isMounted.set(true), 60);

    this.startHeroVideo();
    this.setupScrollReveal();
    this.setupScrollEffects();
    this.setupPointerLight();
  }

  /** Luz especular que sigue al cursor dentro de cada tarjeta de vidrio. */
  protected onCardPointerMove(event: PointerEvent): void {
    const card = event.currentTarget as HTMLElement;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    card.style.setProperty('--my', `${event.clientY - rect.top}px`);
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
        video.play().catch(() => undefined);
      };
      window.addEventListener('click', onFirstInteraction, { once: true, passive: true });
      window.addEventListener('scroll', onFirstInteraction, { once: true, passive: true });
      window.addEventListener('touchstart', onFirstInteraction, { once: true, passive: true });
    });

    // Pausar el loop del video cuando sale de pantalla (ahorro de batería)
    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(([entry]) => {
        if (entry?.isIntersecting) {
          video.play().catch(() => undefined);
        } else {
          video.pause();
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
      { threshold: 0.18, rootMargin: '0px 0px -8% 0px' },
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
        // 0 cuando la sección entra por abajo, 1 cuando su centro pasa el 40% superior
        const raw = (vh * 0.9 - rect.top) / (vh * 0.9 - vh * 0.4 + rect.height * 0.5);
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

  /** Luz ambiental que sigue al cursor en el Hero + inclinación 3D del marco del robot. */
  private setupPointerLight(): void {
    const hero = this.heroRef()?.nativeElement;
    if (!hero || this.reducedMotion() || !window.matchMedia('(pointer: fine)').matches) {
      return;
    }
    const tilt = this.tiltRef()?.nativeElement;
    let frame = 0;
    let lastEvent: PointerEvent | null = null;

    const apply = (): void => {
      frame = 0;
      if (!lastEvent) {
        return;
      }
      const rect = hero.getBoundingClientRect();
      const x = lastEvent.clientX - rect.left;
      const y = lastEvent.clientY - rect.top;
      hero.style.setProperty('--cx', `${x}px`);
      hero.style.setProperty('--cy', `${y}px`);

      if (tilt) {
        const t = tilt.getBoundingClientRect();
        const dx = (lastEvent.clientX - (t.left + t.width / 2)) / (t.width / 2);
        const dy = (lastEvent.clientY - (t.top + t.height / 2)) / (t.height / 2);
        const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
        tilt.style.setProperty('--ry', `${clamp(dx) * 6}deg`);
        tilt.style.setProperty('--rx', `${clamp(dy) * -5}deg`);
      }
    };

    const onMove = (e: PointerEvent): void => {
      lastEvent = e;
      if (!frame) {
        frame = requestAnimationFrame(apply);
      }
    };
    const onLeave = (): void => {
      hero.style.removeProperty('--cx');
      hero.style.removeProperty('--cy');
      tilt?.style.setProperty('--rx', '0deg');
      tilt?.style.setProperty('--ry', '0deg');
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
