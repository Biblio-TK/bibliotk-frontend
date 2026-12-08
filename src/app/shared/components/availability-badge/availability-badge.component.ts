import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type AvailabilityStatusVariant = 'available' | 'loaned' | 'out-of-stock';

interface AvailabilityBadgePresentation {
  variant: AvailabilityStatusVariant;
  label: string;
  countDetail: string | null;
  badgeClasses: string;
  dotClasses: string;
  ariaLabel: string;
}

/**
 * Componente atómico indicador de disponibilidad en estantería (RF-12).
 *
 * Estados visuales diferenciados:
 * - "Disponible ahora" (verde esmeralda) cuando existen ejemplares disponibles o acceso digital.
 * - "Agotado / En préstamo" (ámbar cuando hay ejemplares prestados; rojo cuando no hay existencias disponibles).
 */
@Component({
  selector: 'app-availability-badge',
  standalone: true,
  templateUrl: './availability-badge.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvailabilityBadgeComponent {
  /** Cantidad de copias físicas disponibles para préstamo inmediato. */
  readonly availableCopies = input.required<number>();

  /** Cantidad de copias actualmente en préstamo activo (diferencia ámbar vs. rojo). */
  readonly loanedCopies = input<number>(0);

  /** Cantidad total de copias del título (opcional para mostrar relación N/M). */
  readonly totalCopies = input<number | null>(null);

  /** Formato del material bibliográfico. */
  readonly formato = input<'FISICO' | 'DIGITAL'>('FISICO');

  /** Controla si se muestra el conteo auxiliar de ejemplares junto a la etiqueta principal. */
  readonly showCopyCount = input<boolean>(true);

  /** Etiqueta calculada por el catálogo público; el préstamo en sala tiene su propio estado. */
  readonly etiqueta = input<'DISPONIBLE_AHORA' | 'PRESTAMO_EN_SALA' | 'NO_DISPONIBLE' | null>(null);

  /** Tamaño visual del indicador. */
  readonly size = input<'sm' | 'md'>('sm');

  protected readonly sizeClasses = computed(() =>
    this.size() === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]',
  );

  protected readonly presentation = computed<AvailabilityBadgePresentation>(() => {
    const disponibles = Math.max(0, this.availableCopies());
    const prestados = Math.max(0, this.loanedCopies());
    const total = this.totalCopies();
    const esDigital = this.formato() === 'DIGITAL';

    if (esDigital) {
      return {
        variant: 'available',
        label: 'Disponible ahora',
        countDetail: 'Digital',
        badgeClasses:
          'border-emerald-200/90 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
        dotClasses: 'bg-emerald-500',
        ariaLabel: 'Disponible ahora en formato digital',
      };
    }

    if (this.etiqueta() === 'PRESTAMO_EN_SALA') {
      return {
        variant: 'loaned',
        label: 'Solo consulta en sala',
        countDetail: null,
        badgeClasses:
          'border-amber-200/90 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
        dotClasses: 'bg-amber-500',
        ariaLabel: 'Solo disponible para consulta dentro de la sala',
      };
    }

    if (disponibles > 0) {
      let countDetail: string | null = null;
      if (this.showCopyCount()) {
        if (total !== null && total > 0) {
          countDetail = `${disponibles}/${total}`;
        } else {
          countDetail = disponibles === 1 ? '1 copia' : `${disponibles} copias`;
        }
      }

      return {
        variant: 'available',
        label: 'Disponible ahora',
        countDetail,
        badgeClasses:
          'border-emerald-200/90 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
        dotClasses: 'bg-emerald-500',
        ariaLabel:
          disponibles === 1
            ? 'Disponible ahora, 1 copia disponible'
            : `Disponible ahora, ${disponibles} copias disponibles`,
      };
    }

    if (prestados > 0) {
      return {
        variant: 'loaned',
        label: 'Agotado / En préstamo',
        countDetail: null,
        badgeClasses:
          'border-amber-200/90 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
        dotClasses: 'bg-amber-500',
        ariaLabel: 'Agotado o en préstamo activo',
      };
    }

    return {
      variant: 'out-of-stock',
      label: 'Agotado / En préstamo',
      countDetail: null,
      badgeClasses:
        'border-rose-200/90 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
      dotClasses: 'bg-rose-500',
      ariaLabel: 'Agotado sin ejemplares disponibles',
    };
  });
}
