import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConnectivityObserverService } from '../../../core/services/connectivity-observer.service';
import { OfflineQueueDbService } from '../../../core/services/offline-queue-db.service';

@Component({
  selector: 'app-connectivity-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!observer.isOnline()) {
      <div
        class="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-md"
      >
        <div class="flex items-center gap-2">
          <span class="h-2.5 w-2.5 animate-ping rounded-full bg-white"></span>
          <span>
            Sin conexión al servidor central. Operando en
            <strong>Modo Offline (IndexedDB)</strong>. Las transacciones se encolarán localmente.
          </span>
        </div>
        <span class="rounded-full bg-amber-700/80 px-2.5 py-0.5 font-mono text-[11px]">
          {{ offlineDb.totalPendientes() }} movimiento(s) en cola
        </span>
      </div>
    } @else if (observer.isSyncing()) {
      <div
        class="sticky top-0 z-50 flex items-center gap-2 bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-md"
      >
        <i class="pi pi-spin pi-spinner text-xs"></i>
        <span>
          Conexión restablecida. Sincronizando movimientos locales con el servidor central…
        </span>
      </div>
    }
  `,
})
export class ConnectivityBannerComponent {
  protected readonly observer = inject(ConnectivityObserverService);
  protected readonly offlineDb = inject(OfflineQueueDbService);
}
