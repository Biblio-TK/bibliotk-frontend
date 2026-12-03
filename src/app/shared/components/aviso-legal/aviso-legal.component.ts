import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import { DialogModule } from 'primeng/dialog';

export type PestanaLegal = 'PRIVACIDAD' | 'REGLAMENTO';

/** Ventana con el Aviso de Privacidad y el Reglamento Interno (Sec. 16.2 y 16.5). */
@Component({
  selector: 'app-aviso-legal',
  standalone: true,
  imports: [DialogModule],
  templateUrl: './aviso-legal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvisoLegalComponent {
  readonly visible = model(false);
  readonly pestana = model<PestanaLegal>('PRIVACIDAD');
}
