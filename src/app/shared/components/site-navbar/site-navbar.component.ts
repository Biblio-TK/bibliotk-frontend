import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router, RouterLink } from '@angular/router';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../../core/auth/auth.service';
import { ThemeService } from '../../../core/theme/theme.service';

/** Navbar flotante de las páginas públicas (landing y catálogo). Una sola fuente para ambas. */
@Component({
  selector: 'app-site-navbar',
  standalone: true,
  imports: [RouterLink, Ripple],
  templateUrl: './site-navbar.component.html',
  styleUrl: './site-navbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'cerrarMenu()',
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class SiteNavbarComponent {
  protected readonly themeService = inject(ThemeService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  /** Página donde se muestra; marca su enlace como activo. */
  readonly activa = input<'INICIO' | 'CATALOGO'>('INICIO');
  /** A dónde regresar después de iniciar sesión (opcional). */
  readonly returnUrl = input<string | null>(null);

  protected readonly isScrolled = signal(false);
  protected readonly menuAbierto = signal(false);
  protected readonly rutaPanel = computed(() => {
    const usuario = this.auth.currentUser();
    return usuario ? this.auth.getRedirectUrlForRole(usuario.rol) : null;
  });

  private readonly reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private dropletTimer = 0;

  constructor() {
    const routerSub = this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart || event instanceof NavigationEnd) {
        this.cerrarMenu();
      }
    });

    if (typeof window === 'undefined') {
      this.destroyRef.onDestroy(() => routerSub.unsubscribe());
      return;
    }

    const onScroll = (): void => this.isScrolled.set(window.scrollY > 24);
    const onResize = (): void => {
      if (window.innerWidth >= 768 && this.menuAbierto()) {
        this.menuAbierto.set(false);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    onScroll();
    this.destroyRef.onDestroy(() => {
      routerSub.unsubscribe();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.clearTimeout(this.dropletTimer);
    });
  }

  protected toggleMenu(): void {
    this.menuAbierto.update((abierto) => !abierto);
  }

  protected cerrarMenu(): void {
    if (this.menuAbierto()) {
      this.menuAbierto.set(false);
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.menuAbierto()) {
      return;
    }
    const target = event.target;
    if (target instanceof Node && !this.host.nativeElement.contains(target)) {
      this.menuAbierto.set(false);
    }
  }

  protected onNavDropletTouch(event: PointerEvent, mode: 'hover' | 'click'): void {
    if (this.reducedMotion) return;
    const navEl = event.currentTarget;
    if (!(navEl instanceof HTMLElement)) return;
    const cls = mode === 'click' ? 'is-droplet-click' : 'is-droplet-hover';
    navEl.classList.remove('is-droplet-hover', 'is-droplet-click');
    void navEl.offsetWidth;
    navEl.classList.add(cls);
    window.clearTimeout(this.dropletTimer);
    this.dropletTimer = window.setTimeout(() => {
      navEl.classList.remove('is-droplet-hover', 'is-droplet-click');
    }, 700);
  }
}
