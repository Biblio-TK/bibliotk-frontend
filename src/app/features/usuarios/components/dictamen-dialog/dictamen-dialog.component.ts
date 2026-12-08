import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { BloquearCierreDialogoDirective } from '../../../../shared/directives/bloquear-cierre-dialogo.directive';
import { esCancelacionMfa } from '../../../../core/services/api-error.util';
import type { UsuarioPublicoDto } from '../../../../core/api/models/usuario-publico-dto';
import {
  type AccionDictamen,
  DictamenUsuariosService,
  MAX_MOTIVO,
  requiereMotivo,
} from '../../services/dictamen-usuarios.service';

interface TextosDictamen {
  titulo: string;
  descripcion: string;
  confirmar: string;
  exito: string;
  clase: string;
}

const TEXTOS: Record<AccionDictamen, TextosDictamen> = {
  APROBAR: {
    titulo: 'Aprobar solicitud',
    descripcion: 'La cuenta quedará activa y se emitirá su credencial digital QR.',
    confirmar: 'Confirmar aprobación',
    exito: 'Cuenta aprobada y credencial QR emitida.',
    clase: 'bg-emerald-600 hover:bg-emerald-700',
  },
  RECHAZAR: {
    titulo: 'Rechazar solicitud',
    descripcion: 'La persona verá este motivo al intentar iniciar sesión.',
    confirmar: 'Confirmar rechazo',
    exito: 'La solicitud fue rechazada.',
    clase: 'bg-rose-600 hover:bg-rose-700',
  },
  SUSPENDER: {
    titulo: 'Suspender cuenta',
    descripcion: 'La persona no podrá iniciar sesión ni pedir libros hasta reactivarla.',
    confirmar: 'Confirmar suspensión',
    exito: 'La cuenta fue suspendida.',
    clase: 'bg-amber-600 hover:bg-amber-700',
  },
  REACTIVAR: {
    titulo: 'Reactivar cuenta',
    descripcion:
      'La cuenta volverá a estar activa y se emitirá una nueva credencial QR; habrá que reimprimir el carnet.',
    confirmar: 'Confirmar reactivación',
    exito: 'La cuenta fue reactivada.',
    clase: 'bg-indigo-600 hover:bg-indigo-700',
  },
};

/** Diálogo único para dictaminar una cuenta desde cualquier pantalla. */
@Component({
  selector: 'app-dictamen-dialog',
  standalone: true,
  imports: [DialogModule, BloquearCierreDialogoDirective],
  templateUrl: './dictamen-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictamenDialogComponent {
  readonly usuario = input<UsuarioPublicoDto | null>(null);
  readonly accion = input<AccionDictamen | null>(null);
  readonly resuelto = output<void>();
  readonly cerrado = output<void>();
  /** Se emite si el dictamen falla, para cerrar y recargar datos que ya no son vigentes. */
  readonly fallido = output<void>();

  private readonly dictamen = inject(DictamenUsuariosService);
  private readonly mensajes = inject(MessageService);

  protected readonly maxMotivo = MAX_MOTIVO;
  protected readonly motivo = signal<string>('');
  protected readonly enviando = signal<boolean>(false);

  protected readonly visible = computed(() => this.usuario() !== null && this.accion() !== null);
  protected readonly textos = computed(() => {
    const accion = this.accion();
    return accion ? TEXTOS[accion] : null;
  });
  protected readonly pideMotivo = computed(() => {
    const accion = this.accion();
    return accion !== null && requiereMotivo(accion);
  });
  protected readonly puedeConfirmar = computed(
    () => !this.enviando() && (!this.pideMotivo() || this.motivo().trim().length > 0),
  );

  constructor() {
    effect(() => {
      this.usuario();
      this.accion();
      this.motivo.set('');
    });
  }

  protected onMotivo(event: Event): void {
    this.motivo.set((event.target as HTMLTextAreaElement).value);
  }

  protected cerrar(): void {
    if (!this.enviando()) {
      this.cerrado.emit();
    }
  }

  protected async confirmar(): Promise<void> {
    const usuario = this.usuario();
    const accion = this.accion();
    const textos = this.textos();
    if (!usuario || !accion || !textos || !this.puedeConfirmar()) {
      return;
    }

    this.enviando.set(true);
    try {
      const resultado = await this.dictamen.dictaminar(usuario, accion, this.motivo());
      if (resultado) {
        this.mensajes.add({ severity: 'success', summary: textos.titulo, detail: textos.exito });
        this.resuelto.emit();
      }
    } catch (error: unknown) {
      if (esCancelacionMfa(error)) {
        return;
      }
      this.mensajes.add({
        severity: 'error',
        summary: 'No se pudo registrar el dictamen',
        detail: error instanceof Error ? error.message : 'Intenta nuevamente.',
      });
      this.fallido.emit();
    } finally {
      this.enviando.set(false);
    }
  }
}
