import { Directive, booleanAttribute, inject, input } from '@angular/core';
import { Dialog } from 'primeng/dialog';

/**
 * Impide cerrar un `p-dialog` (botón X, clic fuera o tecla Esc) mientras `appBloquearCierre`
 * sea verdadero, p. ej. durante un guardado.
 *
 * PrimeNG enlaza el cierre por clic en la máscara al abrir el diálogo, así que cambiar
 * `dismissableMask` o `closable` a mitad de la operación no lo detiene; por eso se intercepta
 * `close()`, que es el punto común de las tres vías de cierre.
 */
@Directive({ selector: 'p-dialog[appBloquearCierre]', standalone: true })
export class BloquearCierreDialogoDirective {
  readonly appBloquearCierre = input(false, { transform: booleanAttribute });

  constructor() {
    const dialogo = inject(Dialog);
    const cerrar = dialogo.close.bind(dialogo);
    dialogo.close = (event: Event): void => {
      if (this.appBloquearCierre()) {
        event.preventDefault();
        return;
      }
      cerrar(event);
    };
  }
}
