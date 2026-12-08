import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { BookCoverFallbackDirective } from '../../shared/directives/book-cover-fallback.directive';
import { BarcodeScannerModalComponent } from '../catalogacion/components/barcode-scanner-modal/barcode-scanner-modal.component';
import { LectorNavbarComponent } from '../lector/components/lector-navbar/lector-navbar.component';
import { AutoprestamoService, type TicketAutoprestamo } from './autoprestamo.service';
import { SesionKioscoService } from './sesion-kiosco.service';
import {
  AVISO_TICKET_PENDIENTE,
  ESTADO_TICKET_PENDIENTE,
  TicketPdfService,
} from './ticket-pdf.service';
import { ArchivoUrlPipe } from '../../shared/pipes/archivo-url.pipe';

export { INACTIVIDAD_MS } from './sesion-kiosco.service';

/**
 * Autopréstamo en dos pasos con ticket digital (Wireframe 15.A.4). Al finalizar se genera
 * una solicitud pendiente: los préstamos se crean cuando el bibliotecario autoriza la salida.
 */
@Component({
  selector: 'app-autoprestamo-page',
  standalone: true,
  imports: [
    ToastModule,
    LectorNavbarComponent,
    BarcodeScannerModalComponent,
    ArchivoUrlPipe,
    BookCoverFallbackDirective,
  ],
  templateUrl: './autoprestamo-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutoprestamoPageComponent implements OnInit {
  protected readonly autoprestamo = inject(AutoprestamoService);
  private readonly kiosco = inject(SesionKioscoService);
  private readonly ticketPdf = inject(TicketPdfService);
  private readonly mensajes = inject(MessageService);

  protected readonly codigo = signal<string>('');
  protected readonly errorCodigo = signal<string | null>(null);
  protected readonly agregando = signal<boolean>(false);
  protected readonly camaraAbierta = signal<boolean>(false);
  protected readonly ticket = signal<TicketAutoprestamo | null>(null);
  protected readonly qrTicket = signal<string | null>(null);
  protected readonly fotoFallida = signal<boolean>(false);
  protected readonly errorConfirmacion = signal<string | null>(null);
  protected readonly estadoPendiente = ESTADO_TICKET_PENDIENTE;
  protected readonly avisoPendiente = AVISO_TICKET_PENDIENTE;

  protected readonly usuario = computed(() => this.autoprestamo.expediente()?.usuario ?? null);
  protected readonly elegibilidad = this.autoprestamo.elegibilidad;
  protected readonly paso = computed(() =>
    this.ticket() ? 3 : this.elegibilidad()?.habilitado ? 2 : 1,
  );
  protected readonly nombre = computed(() => {
    const usuario = this.usuario();
    return usuario ? `${usuario.nombre} ${usuario.apellidos}` : '';
  });
  protected readonly iniciales = computed(() => {
    const usuario = this.usuario();
    return usuario ? `${usuario.nombre.charAt(0)}${usuario.apellidos.charAt(0)}`.toUpperCase() : '';
  });
  protected readonly devolucionEstimada = computed(() => {
    const dias = this.usuario()?.diasPrestamo ?? 0;
    return dias > 0 ? this.fecha(new Date(Date.now() + dias * 86_400_000).toISOString()) : '—';
  });

  ngOnInit(): void {
    this.kiosco.activar();
    void this.autoprestamo.iniciar();
  }

  protected onCodigo(event: Event): void {
    this.codigo.set((event.target as HTMLInputElement).value);
    this.errorCodigo.set(null);
  }

  protected async agregar(codigo = this.codigo()): Promise<void> {
    if (this.agregando()) {
      return;
    }
    this.agregando.set(true);
    this.errorCodigo.set(null);
    try {
      await this.autoprestamo.agregar(codigo);
      this.codigo.set('');
    } catch (error: unknown) {
      this.errorCodigo.set(error instanceof Error ? error.message : 'No se pudo agregar el libro.');
    } finally {
      this.agregando.set(false);
    }
  }

  protected alEscanear(codigo: string): void {
    this.camaraAbierta.set(false);
    void this.agregar(codigo);
  }

  protected async finalizar(): Promise<void> {
    this.errorConfirmacion.set(null);
    let ticket: TicketAutoprestamo | null;
    try {
      ticket = await this.autoprestamo.confirmar();
    } catch (error: unknown) {
      this.errorConfirmacion.set(
        error instanceof Error ? error.message : 'No fue posible generar tu solicitud.',
      );
      return;
    }
    if (!ticket) {
      return;
    }
    this.ticket.set(ticket);
    try {
      this.qrTicket.set(await this.ticketPdf.qr(ticket));
    } catch {
      this.qrTicket.set(null);
    }
  }

  protected imprimir(): void {
    window.print();
  }

  protected async descargar(): Promise<void> {
    const ticket = this.ticket();
    const usuario = this.usuario();
    if (!ticket || !usuario) {
      return;
    }
    try {
      await this.ticketPdf.descargar(ticket, {
        nombre: this.nombre(),
        matricula: usuario.matriculaOIdentificador,
      });
    } catch {
      this.mensajes.add({
        severity: 'error',
        summary: 'No se pudo generar el PDF',
        detail: 'Imprime el ticket o intenta de nuevo.',
      });
    }
  }

  protected async nuevoAutoprestamo(): Promise<void> {
    this.ticket.set(null);
    this.qrTicket.set(null);
    this.errorConfirmacion.set(null);
    await this.autoprestamo.iniciar();
  }

  protected terminar(): void {
    this.kiosco.cerrarSesion();
  }

  protected fecha(iso: string): string {
    const valor = new Date(iso);
    return Number.isNaN(valor.getTime())
      ? '—'
      : new Intl.DateTimeFormat('es-MX', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }).format(valor);
  }

  protected fechaHora(iso: string): string {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(iso),
    );
  }
}
