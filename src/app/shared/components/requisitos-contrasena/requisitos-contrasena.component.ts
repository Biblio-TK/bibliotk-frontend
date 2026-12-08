import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { REQUISITOS_CONTRASENA } from '../../validators/usuario.validators';

/** Lista los requisitos de la contraseña robusta y marca los que ya se cumplen. */
@Component({
  selector: 'app-requisitos-contrasena',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="mt-1.5 grid gap-0.5 sm:grid-cols-2" aria-label="Requisitos de la contraseña">
      @for (requisito of estado(); track requisito.id) {
        <li
          class="flex items-center gap-1.5 text-[10.5px]"
          [class.text-emerald-700]="requisito.ok"
          [class.text-slate-500]="!requisito.ok"
          [attr.data-requisito]="requisito.id"
          [attr.data-cumple]="requisito.ok"
        >
          <i
            class="pi text-[9px]"
            [class.pi-check-circle]="requisito.ok"
            [class.pi-circle]="!requisito.ok"
            aria-hidden="true"
          ></i>
          <span>{{ requisito.texto }}</span>
          <span class="sr-only">{{ requisito.ok ? '(cumplido)' : '(pendiente)' }}</span>
        </li>
      }
    </ul>
  `,
})
export class RequisitosContrasenaComponent {
  readonly valor = input<string | null>('');

  protected readonly estado = computed(() => {
    const valor = this.valor() ?? '';
    return REQUISITOS_CONTRASENA.map((r) => ({ id: r.id, texto: r.texto, ok: r.cumple(valor) }));
  });
}
