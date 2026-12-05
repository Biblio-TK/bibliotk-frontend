import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RecaptchaService } from '../../../core/services/recaptcha.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { environment } from '../../../../environments/environment';

const AVISO_CADUCADO = 'La verificación caducó. Márcala de nuevo.';
const AVISO_FALLO_WIDGET =
  'No se pudo completar la verificación. Revisa tu conexión e inténtalo de nuevo.';

interface BiblioTkRuntimeEnv {
  recaptchaSiteKey?: string;
}

interface GlobalConBiblioTkEnv {
  __BIBLIOTK_ENV__?: BiblioTkRuntimeEnv;
}

/**
 * Casilla «No soy un robot» (Google reCAPTCHA v2) para formularios públicos.
 * Emite el token al marcarla y `null` cuando caduca, falla o se reinicia.
 */
@Component({
  selector: 'app-recaptcha',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center gap-2">
      <div #contenedor data-recaptcha-widget class="min-h-19.5"></div>
      @if (sinClave()) {
        <div
          role="alert"
          class="w-full rounded-xl border border-red-300/60 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700"
        >
          La verificación anti-bot no está disponible en este momento. Intenta más tarde.
        </div>
      } @else if (noDisponible()) {
        <div
          role="alert"
          class="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-red-300/60 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700"
        >
          <span>No se pudo cargar la verificación anti-bot.</span>
          <button
            type="button"
            data-reintentar-captcha
            (click)="iniciar()"
            class="cursor-pointer rounded-lg border border-red-400/60 px-3 py-1 text-xs font-semibold hover:bg-red-500/10"
          >
            Reintentar
          </button>
        </div>
      } @else if (aviso(); as mensaje) {
        <p role="alert" class="text-center text-sm font-medium text-amber-700">{{ mensaje }}</p>
      }
      <p aria-live="polite" class="text-center text-sm font-medium text-amber-700">
        @if (!token() && recordatorio() && !aviso() && !noDisponible() && !sinClave()) {
          Marca la casilla «No soy un robot» para enviar tu solicitud.
        }
      </p>
    </div>
  `,
})
export class RecaptchaComponent {
  private readonly recaptcha = inject(RecaptchaService);
  private readonly theme = inject(ThemeService);
  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('contenedor');
  private widgetId: number | null = null;
  private destruido = false;

  /** Muestra el recordatorio de marcar la casilla (p. ej. tras intentar enviar sin hacerlo). */
  readonly recordatorio = input(false);
  /** Tema fijo del widget; sin valor sigue el modo Día/Noche del sitio. */
  readonly tema = input<'light' | 'dark' | null>(null);
  readonly tokenCambio = output<string | null>();

  protected readonly token = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly noDisponible = signal(false);
  protected readonly sinClave = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
    afterNextRender(() => void this.iniciar());
  }

  /** Borra el token y deja la casilla sin marcar (Google acepta cada token una sola vez). */
  reiniciar(): void {
    this.cambiarToken(null);
    if (this.widgetId === null) {
      return;
    }
    try {
      this.recaptcha.reiniciar(this.widgetId);
    } catch {
      this.noDisponible.set(true);
    }
  }

  /** Carga el script de Google si hace falta y dibuja la casilla. También sirve para reintentar. */
  protected async iniciar(): Promise<void> {
    this.noDisponible.set(false);
    const siteKey = this.obtenerSiteKey();
    if (!siteKey) {
      this.sinClave.set(true);
      return;
    }
    try {
      await this.recaptcha.cargar();
      if (this.destruido) {
        return;
      }
      this.widgetId = this.recaptcha.renderizar(this.contenedor().nativeElement, {
        siteKey,
        tema: this.tema() ?? (this.theme.isDark() ? 'dark' : 'light'),
        alResolver: (token) => {
          this.aviso.set(null);
          this.cambiarToken(token);
        },
        alCaducar: () => this.descartar(AVISO_CADUCADO),
        alFallar: () => this.descartar(AVISO_FALLO_WIDGET),
      });
    } catch {
      if (!this.destruido) {
        this.noDisponible.set(true);
      }
    }
  }

  private obtenerSiteKey(): string {
    const envGlobal = (globalThis as GlobalConBiblioTkEnv).__BIBLIOTK_ENV__;
    const runtimeKey =
      typeof envGlobal?.recaptchaSiteKey === 'string' ? envGlobal.recaptchaSiteKey.trim() : '';
    return runtimeKey || environment.recaptchaSiteKey.trim();
  }

  private descartar(aviso: string): void {
    this.aviso.set(aviso);
    this.cambiarToken(null);
  }

  private cambiarToken(token: string | null): void {
    this.token.set(token);
    this.tokenCambio.emit(token);
  }
}
