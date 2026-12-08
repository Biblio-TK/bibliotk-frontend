import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import Aura from '@primeuix/themes/aura';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { provideApiConfiguration } from './core/api/api-configuration';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthService } from './core/auth/auth.service';
import { mfaStepUpInterceptor } from './core/auth/mfa-step-up.interceptor';
import { OfflineSyncService } from './core/services/offline-sync.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, mfaStepUpInterceptor])),
    provideApiConfiguration(environment.apiUrl),
    MessageService,
    // El heartbeat de conectividad impide que la app quede "estable"; registrar a los 5 s
    // garantiza que el mostrador quede en caché en la primera visita en línea.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:5000',
    }),
    // Instancia el motor offline al arrancar para escuchar reconexiones aunque el panel no esté abierto.
    provideAppInitializer(() => {
      inject(OfflineSyncService);
    }),
    // Revalida con GET /auth/me el usuario guardado; no se espera para que el arranque offline no se bloquee.
    provideAppInitializer(() => {
      void inject(AuthService).revalidarSesion();
    }),
    providePrimeNG({
      theme: {
        preset: Aura,
        options: {
          darkModeSelector: '[data-theme="dark"]',
        },
      },
      ripple: true,
    }),
  ],
};
