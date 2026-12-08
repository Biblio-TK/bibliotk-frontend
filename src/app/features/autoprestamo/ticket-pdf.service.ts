import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';
import { toDataURL } from 'qrcode';
import type { TicketAutoprestamo } from './autoprestamo.service';
import { codificarTicket } from './ticket-autoprestamo';

export interface LectorTicket {
  nombre: string;
  matricula: string;
}

const ANCHO_MM = 80;

/** Estado visible del ticket mientras el bibliotecario no autorice la salida. */
export const ESTADO_TICKET_PENDIENTE = 'Pendiente de autorización en mostrador';
export const AVISO_TICKET_PENDIENTE =
  'Este ticket no es un préstamo válido hasta que el bibliotecario autorice la salida.';

/** Comprobante de solicitud de autopréstamo en formato de ticket (80 mm) e imagen QR. */
@Injectable({ providedIn: 'root' })
export class TicketPdfService {
  qr(ticket: TicketAutoprestamo, ancho = 320): Promise<string> {
    return toDataURL(codificarTicket(ticket.folio), {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: ancho,
    });
  }

  async descargar(ticket: TicketAutoprestamo, lector: LectorTicket): Promise<void> {
    const alto = 140 + ticket.ejemplares.length * 14;
    const pdf = new jsPDF({ unit: 'mm', format: [ANCHO_MM, alto] });
    const centro = ANCHO_MM / 2;
    let y = 10;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text('BIBLIO-TK', centro, y, { align: 'center' });
    y += 5;
    pdf.setFontSize(8);
    pdf.text('Solicitud de autopréstamo', centro, y, { align: 'center' });
    y += 5;
    pdf.text(`Folio: ${ticket.folio}`, centro, y, { align: 'center' });
    y += 5;
    pdf.text(ESTADO_TICKET_PENDIENTE.toUpperCase(), centro, y, { align: 'center' });
    y += 4;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    const aviso = pdf.splitTextToSize(AVISO_TICKET_PENDIENTE, ANCHO_MM - 12) as string[];
    pdf.text(aviso, centro, y, { align: 'center' });
    y += aviso.length * 3 + 5;
    pdf.setFontSize(8);

    pdf.setFont('helvetica', 'normal');
    for (const [etiqueta, valor] of [
      ['Fecha', fechaHora(ticket.emitido)],
      ['Vigente hasta', fechaHora(ticket.expiraEn)],
      ['Lector', lector.nombre],
      ['Matrícula', lector.matricula],
    ]) {
      pdf.text(`${etiqueta}: ${valor}`, 6, y);
      y += 5;
    }

    y += 2;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Ejemplares', 6, y);
    pdf.setFont('helvetica', 'normal');
    for (const ejemplar of ticket.ejemplares) {
      y += 5;
      pdf.text(pdf.splitTextToSize(ejemplar.titulo, ANCHO_MM - 12) as string[], 6, y);
      y += 4;
      pdf.text(`${ejemplar.codigoInventario} · ${ejemplar.signaturaTopografica}`, 6, y);
      y += 1;
    }

    y += 7;
    pdf.text(`Total solicitado: ${ticket.ejemplares.length} libro(s)`, 6, y);
    y += 4;
    pdf.addImage(await this.qr(ticket, 400), 'PNG', centro - 18, y, 36, 36);
    y += 40;
    pdf.setFontSize(7);
    pdf.text('Presenta este ticket en el mostrador para autorizar tu salida.', centro, y, {
      align: 'center',
    });

    pdf.save(`ticket-${ticket.folio}.pdf`);
  }
}

function fechaHora(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}
