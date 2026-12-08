import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

const CALLBACK_GLOBAL = 'bibliotkRecaptchaListo';
const URL_SCRIPT = `https://www.google.com/recaptcha/api.js?onload=${CALLBACK_GLOBAL}&render=explicit`;
/** Si Google no avisa en este tiempo (p. ej. gstatic bloqueado) se considera que no cargó. */
const ESPERA_MAXIMA_MS = 15_000;

export interface OpcionesRecaptcha {
  siteKey: string;
  tema: 'light' | 'dark';
  alResolver: (token: string) => void;
  alCaducar: () => void;
  alFallar: () => void;
}

interface ParametrosRender {
  sitekey: string;
  theme: 'light' | 'dark';
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

interface Grecaptcha {
  render(contenedor: HTMLElement, parametros: ParametrosRender): number;
  reset(widgetId?: number): void;
}

type VentanaRecaptcha = Window & {
  grecaptcha?: Grecaptcha;
  [CALLBACK_GLOBAL]?: () => void;
};

/** Carga Google reCAPTCHA v2 (render explícito) una sola vez y envuelve su API. */
@Injectable({ providedIn: 'root' })
export class RecaptchaService {
  private readonly documento = inject(DOCUMENT);
  private carga: Promise<void> | null = null;

  private get ventana(): VentanaRecaptcha {
    return this.documento.defaultView as VentanaRecaptcha;
  }

  cargar(): Promise<void> {
    if (this.carga) {
      return this.carga;
    }
    if (typeof this.ventana.grecaptcha?.render === 'function') {
      this.carga = Promise.resolve();
      return this.carga;
    }

    this.carga = new Promise<void>((resolve, reject) => {
      const script = this.documento.createElement('script');
      script.src = URL_SCRIPT;
      script.async = true;
      script.defer = true;

      const fallar = (): void => {
        clearTimeout(espera);
        script.remove();
        this.carga = null;
        reject(new Error('No se pudo cargar Google reCAPTCHA.'));
      };
      const espera = setTimeout(fallar, ESPERA_MAXIMA_MS);
      this.ventana[CALLBACK_GLOBAL] = () => {
        clearTimeout(espera);
        resolve();
      };
      script.addEventListener('error', fallar);
      this.documento.head.appendChild(script);
    });
    return this.carga;
  }

  renderizar(contenedor: HTMLElement, opciones: OpcionesRecaptcha): number {
    return this.api().render(contenedor, {
      sitekey: opciones.siteKey,
      theme: opciones.tema,
      callback: (token) => opciones.alResolver(token),
      'expired-callback': () => opciones.alCaducar(),
      'error-callback': () => opciones.alFallar(),
    });
  }

  reiniciar(widgetId: number): void {
    this.api().reset(widgetId);
  }

  private api(): Grecaptcha {
    const grecaptcha = this.ventana.grecaptcha;
    if (!grecaptcha) {
      throw new Error('Google reCAPTCHA no está cargado.');
    }
    return grecaptcha;
  }
}
