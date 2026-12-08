import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';
import { toDataURL } from 'qrcode';
import type { CredencialQrDto } from '../../../core/api/models/credencial-qr-dto';
import type { CredencialQrLectorDto } from '../../../core/api/models/credencial-qr-lector-dto';
import type { UsuarioCredencialLectorDto } from '../../../core/api/models/usuario-credencial-lector-dto';
import type { UsuarioPublicoDto } from '../../../core/api/models/usuario-publico-dto';
import { TERMINOS_CARNET } from './terminos-carnet';
import { resolverUrlArchivo } from '../../../shared/utils/archivo-url';

const CARD_WIDTH_MM = 85.6;
const CARD_HEIGHT_MM = 53.98;

const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;

const COLOR_INK = '#0f172a';
const COLOR_MUTED = '#64748b';
const COLOR_ACCENT = '#4f46e5';
const COLOR_LINE = '#e2e8f0';

const MESES_CORTOS = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

/**
 * Genera el carnet digital oficial de Biblio-TK en PDF listo para impresión.
 * El gafete se dibuja centrado en una hoja A4 con guías de corte.
 */
@Injectable({ providedIn: 'root' })
export class CarnetPdfService {
  async generarCarnet(usuario: UsuarioPublicoDto, credencial: CredencialQrDto): Promise<void> {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const origenX = (PAGE_WIDTH_MM - CARD_WIDTH_MM) / 2;
    const origenY = (PAGE_HEIGHT_MM - CARD_HEIGHT_MM) / 2;

    this.dibujarGuiaDeCorte(pdf, origenX, origenY);

    pdf.setFillColor(255, 255, 255);
    pdf.rect(origenX, origenY, CARD_WIDTH_MM, CARD_HEIGHT_MM, 'F');

    await this.dibujarCabecera(pdf, origenX, origenY);
    await this.dibujarFotografia(pdf, origenX, origenY, usuario);
    this.dibujarDatos(pdf, origenX, origenY, usuario, credencial);
    await this.dibujarCodigoQr(pdf, origenX, origenY, credencial.qrTokenHash);
    this.dibujarPie(pdf, origenX, origenY);

    pdf.setDrawColor(COLOR_LINE);
    pdf.setLineWidth(0.3);
    pdf.rect(origenX, origenY, CARD_WIDTH_MM, CARD_HEIGHT_MM);

    this.dibujarTerminos(pdf, origenX, origenY);

    pdf.save(`carnet-bibliotk-${this.sanitizarNombre(this.matricula(usuario))}.pdf`);
  }

  async generarQrDataUrl(token: string, width = 480): Promise<string> {
    return toDataURL(token, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width,
      color: { dark: COLOR_INK, light: '#ffffff' },
    });
  }

  /**
   * Adaptador para el expediente del portal del lector. Reutiliza exactamente el
   * mismo dibujado del carnet oficial sin duplicar lógica de PDF.
   */
  async generarCarnetLector(
    usuario: UsuarioCredencialLectorDto,
    credencial: CredencialQrLectorDto,
  ): Promise<void> {
    await this.generarCarnet(
      {
        aceptoTerminos: false,
        apellidos: usuario.apellidos,
        aprobadoPorId: null,
        carreraOArea: usuario.facultadOArea ?? usuario.carreraOArea ?? null,
        createdAt: credencial.fechaEmision,
        diasPrestamo: usuario.diasPrestamo,
        email: usuario.email,
        estado: this.toEstadoUsuario(usuario.estado),
        fechaAprobacion: credencial.fechaEmision,
        fechaConsentimientoDatos: null,
        fotografiaUrl: usuario.fotografiaUrl,
        id: usuario.id,
        limiteLibros: usuario.limiteLibros,
        matriculaOIdentificador: usuario.matriculaOIdentificador,
        motivoRechazoOSuspension: null,
        nombre: usuario.nombre,
        rol: 'LECTOR',
        telefono: null,
        ultimoAcceso: null,
        updatedAt: credencial.fechaEmision,
      },
      {
        estaActiva: credencial.estaActiva,
        fechaEmision: credencial.fechaEmision,
        fechaExpiracion: credencial.fechaExpiracion,
        id: credencial.id,
        qrTokenHash: credencial.qrTokenHash,
        updatedAt: credencial.fechaEmision,
        usuarioId: usuario.id,
      },
    );
  }

  private toEstadoUsuario(estado: string): UsuarioPublicoDto['estado'] {
    const estados: UsuarioPublicoDto['estado'][] = [
      'PENDIENTE',
      'ACTIVO',
      'RECHAZADO',
      'SUSPENDIDO',
      'INACTIVO',
    ];

    return estados.find((valor) => valor === estado) ?? 'ACTIVO';
  }

  private dibujarGuiaDeCorte(pdf: jsPDF, origenX: number, origenY: number): void {
    const margen = 3;

    pdf.setDrawColor('#cbd5e1');
    pdf.setLineWidth(0.15);
    pdf.setLineDashPattern([1, 1], 0);
    pdf.rect(
      origenX - margen,
      origenY - margen,
      CARD_WIDTH_MM + margen * 2,
      CARD_HEIGHT_MM + margen * 2,
      'S',
    );
    pdf.setLineDashPattern([], 0);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor('#94a3b8');
    pdf.text(
      'BIBLIO-TK · CREDENCIAL DIGITAL DE ALUMNO · RECORTAR POR LA LÍNEA PUNTEADA',
      PAGE_WIDTH_MM / 2,
      origenY - margen - 3,
      { align: 'center' },
    );
  }

  private async dibujarCabecera(pdf: jsPDF, origenX: number, origenY: number): Promise<void> {
    pdf.setFillColor(COLOR_INK);
    pdf.rect(origenX, origenY, CARD_WIDTH_MM, 9.4, 'F');
    pdf.setFillColor(COLOR_ACCENT);
    pdf.rect(origenX, origenY + 9.4, CARD_WIDTH_MM, 0.7, 'F');

    const logo = await this.imagenADataUrl('/logo-bibliotk.png');
    if (logo) {
      pdf.addImage(logo, 'JPEG', origenX + 4.2, origenY + 1.4, 6.6, 6.6);
    }

    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text('BIBLIO-TK', origenX + 13, origenY + 4.8);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(3.4);
    pdf.setTextColor(203, 213, 225);
    pdf.text('CENTRO DE INFORMACIÓN Y SERVICIOS BIBLIOTECARIOS', origenX + 13, origenY + 7.6);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(3.6);
    pdf.setTextColor(165, 180, 252);
    pdf.text('CREDENCIAL DE ALUMNO', origenX + CARD_WIDTH_MM - 4.2, origenY + 6.9, {
      align: 'right',
    });
  }

  private async dibujarFotografia(
    pdf: jsPDF,
    origenX: number,
    origenY: number,
    usuario: UsuarioPublicoDto,
  ): Promise<void> {
    const x = origenX + 4.2;
    const y = origenY + 12.6;
    const ancho = 17;
    const alto = 21;

    const urlFoto = resolverUrlArchivo(usuario.fotografiaUrl);
    const foto = urlFoto ? await this.imagenADataUrl(urlFoto) : null;

    if (foto) {
      pdf.addImage(foto, 'JPEG', x, y, ancho, alto);
      pdf.setDrawColor(COLOR_LINE);
      pdf.setLineWidth(0.25);
      pdf.rect(x, y, ancho, alto);
      return;
    }

    pdf.setFillColor('#e2e8f0');
    pdf.roundedRect(x, y, ancho, alto, 1.6, 1.6, 'F');
    pdf.setFillColor(COLOR_INK);
    pdf.circle(x + ancho / 2, y + alto / 2 - 3.2, 3.4, 'F');
    pdf.setFillColor('#cbd5e1');
    pdf.circle(x + ancho / 2, y + alto / 2 - 4.4, 1.35, 'F');

    pdf.setFillColor(COLOR_INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(255, 255, 255);
    pdf.text(this.iniciales(usuario), x + ancho / 2, y + alto - 4, {
      align: 'center',
    });
  }

  private dibujarDatos(
    pdf: jsPDF,
    origenX: number,
    origenY: number,
    usuario: UsuarioPublicoDto,
    credencial: CredencialQrDto,
  ): void {
    const x = origenX + 24.6;
    const anchoTexto = CARD_WIDTH_MM - 24.6 - 4.2;
    let y = origenY + 14.2;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(3.4);
    pdf.setTextColor(COLOR_MUTED);
    pdf.text('ALUMNO / TITULAR', x, y);
    y += 3.9;

    const nombreCompleto = this.nombreCompleto(usuario).toUpperCase();
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor(COLOR_INK);
    const lineasNombre = pdf.splitTextToSize(nombreCompleto, anchoTexto) as string[];
    const nombreVisible = lineasNombre.slice(0, 2);
    pdf.text(nombreVisible, x, y);
    y += nombreVisible.length * 3.5 + 1.6;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(3.4);
    pdf.setTextColor(COLOR_MUTED);
    pdf.text('MATRÍCULA', x, y);
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(COLOR_INK);
    pdf.text(this.matricula(usuario), x + 12, y);
    y += 4.2;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(3.4);
    pdf.setTextColor(COLOR_MUTED);
    pdf.text('CARRERA', x, y);
    y += 3.4;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5.2);
    pdf.setTextColor('#334155');
    const carrera = usuario.carreraOArea?.trim() || 'SIN CARRERA REGISTRADA';
    const lineasCarrera = (pdf.splitTextToSize(carrera, anchoTexto) as string[]).slice(0, 2);
    pdf.text(lineasCarrera, x, y);
    y += lineasCarrera.length * 2.5 + 1.4;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(3.4);
    pdf.setTextColor(COLOR_MUTED);
    pdf.text('VIGENCIA', x, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(5.4);
    pdf.setTextColor(COLOR_INK);
    pdf.text(this.vigencia(credencial.fechaExpiracion), x + 12, y);

    pdf.setDrawColor(COLOR_LINE);
    pdf.setLineWidth(0.3);
    pdf.line(origenX + 4.2, origenY + 36.8, origenX + CARD_WIDTH_MM - 4.2, origenY + 36.8);
  }

  private async dibujarCodigoQr(
    pdf: jsPDF,
    origenX: number,
    origenY: number,
    token: string,
  ): Promise<void> {
    const tamano = 12.6;
    const x = origenX + (CARD_WIDTH_MM - tamano) / 2;

    try {
      const qr = await this.generarQrDataUrl(token, 600);
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(COLOR_LINE);
      pdf.setLineWidth(0.2);
      pdf.roundedRect(x - 1, origenY + 38.2, tamano + 2, tamano + 2, 1, 1, 'FD');
      pdf.addImage(qr, 'PNG', x, origenY + 39.2, tamano, tamano);
    } catch {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5);
      pdf.setTextColor(COLOR_MUTED);
      pdf.text('Código QR no disponible', origenX + CARD_WIDTH_MM / 2, origenY + 45, {
        align: 'center',
      });
    }
  }

  private dibujarPie(pdf: jsPDF, origenX: number, origenY: number): void {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(3.5);
    pdf.setTextColor(COLOR_MUTED);
    pdf.text(
      'Escanea este código en el mostrador para préstamos',
      origenX + CARD_WIDTH_MM / 2,
      origenY + 52.2,
      { align: 'center' },
    );

    pdf.setFillColor(COLOR_ACCENT);
    pdf.rect(origenX, origenY + CARD_HEIGHT_MM - 0.7, CARD_WIDTH_MM, 0.7, 'F');
  }

  /** Se dibujan debajo del carnet, fuera de las guías de corte. */
  private dibujarTerminos(pdf: jsPDF, origenX: number, origenY: number): void {
    const inicioY = origenY + CARD_HEIGHT_MM + 16;

    pdf.setTextColor(COLOR_INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.text('Términos de uso', origenX, inicioY);

    pdf.setTextColor(COLOR_MUTED);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    TERMINOS_CARNET.forEach((termino, indice) => {
      pdf.text(`${indice + 1}. ${termino}`, origenX, inicioY + 5 + indice * 4.5);
    });
  }

  private async imagenADataUrl(url: string): Promise<string | null> {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      return null;
    }

    const imagen = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });

    if (!imagen) {
      return null;
    }

    try {
      const maximo = 700;
      const escala = Math.min(1, maximo / Math.max(imagen.naturalWidth, imagen.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
      canvas.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
      const contexto = canvas.getContext('2d');
      if (!contexto) {
        return null;
      }
      contexto.fillStyle = '#ffffff';
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      contexto.drawImage(imagen, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.92);
    } catch {
      return null;
    }
  }

  private nombreCompleto(usuario: UsuarioPublicoDto): string {
    return `${usuario.nombre} ${usuario.apellidos}`.trim();
  }

  private matricula(usuario: UsuarioPublicoDto): string {
    return usuario.matriculaOIdentificador.trim();
  }

  private iniciales(usuario: UsuarioPublicoDto): string {
    const inicialNombre = usuario.nombre.trim().charAt(0);
    const inicialApellido = usuario.apellidos.trim().charAt(0);
    return `${inicialNombre}${inicialApellido}`.toUpperCase() || 'AL';
  }

  private vigencia(fechaExpiracion: string | null): string {
    if (!fechaExpiracion) {
      return 'SIN VENCIMIENTO';
    }

    const fecha = new Date(fechaExpiracion);
    if (Number.isNaN(fecha.getTime())) {
      return 'SIN VENCIMIENTO';
    }

    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${dia} / ${MESES_CORTOS[fecha.getMonth()]} / ${fecha.getFullYear()}`;
  }

  private sanitizarNombre(valor: string): string {
    return valor.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'alumno';
  }
}
