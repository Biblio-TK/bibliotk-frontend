import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { ToastModule } from 'primeng/toast';
import type { PrestamoResumenLectorDto } from '../../../../core/api/models/prestamo-resumen-lector-dto';
import { AuthService } from '../../../../core/auth/auth.service';
import { CarnetPdfService } from '../../../usuarios/services/carnet-pdf.service';
import { MiCredencialService } from '../../services/mi-credencial.service';

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

interface BarraCodigo {
  x: number;
  ancho: number;
}

/**
 * Vista oficial de autogestión de la credencial digital del alumno.
 * Toda la información mostrada proviene de los endpoints generados desde OpenAPI.
 */
@Component({
  selector: 'app-credencial-page',
  standalone: true,
  imports: [FormsModule, RouterLink, DialogModule, ToastModule],
  templateUrl: './credencial-page.component.html',
  styleUrl: './credencial-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CredencialPageComponent implements OnInit {
  private readonly credencialService = inject(MiCredencialService);
  private readonly carnetPdf = inject(CarnetPdfService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);

  protected readonly authUser = inject(AuthService).currentUser;
  private readonly buscador = viewChild<ElementRef<HTMLInputElement>>('buscador');

  protected readonly data = this.credencialService.credencial;
  protected readonly prestamos = this.credencialService.prestamos;
  protected readonly loading = this.credencialService.loading;
  protected readonly error = this.credencialService.error;

  protected readonly terminoBusqueda = signal<string>('');
  protected readonly qrModalVisible = signal<boolean>(false);
  protected readonly qrCardDataUrl = signal<string | null>(null);
  protected readonly qrModalDataUrl = signal<string | null>(null);
  protected readonly generandoPdf = signal<boolean>(false);
  protected readonly fotoFallida = signal<boolean>(false);

  protected readonly usuario = computed(() => this.data()?.usuario ?? null);
  protected readonly credencialQr = computed(() => this.data()?.credencialQr ?? null);
  protected readonly circulacion = computed(() => this.data()?.estadoCirculacion ?? null);

  protected readonly nombreCompleto = computed(() => {
    const usuario = this.usuario();
    if (usuario) {
      return `${usuario.nombre} ${usuario.apellidos}`.trim();
    }

    const autenticado = this.authUser();
    return autenticado ? `${autenticado.nombre} ${autenticado.apellidos}`.trim() : 'Estudiante';
  });

  protected readonly iniciales = computed(() => {
    const fuente = this.usuario() ?? this.authUser();
    if (!fuente) {
      return 'AL';
    }

    return `${fuente.nombre.charAt(0)}${fuente.apellidos.charAt(0)}`.toUpperCase() || 'AL';
  });

  protected readonly matricula = computed(
    () =>
      this.usuario()?.matriculaOIdentificador ??
      this.authUser()?.matriculaOIdentificador ??
      'Sin matrícula',
  );

  protected readonly fotoUrl = computed(() =>
    this.fotoFallida() ? null : (this.usuario()?.fotografiaUrl ?? null),
  );

  protected readonly nivelAcademico = computed(() => {
    const carrera = this.usuario()?.carreraOArea?.toLowerCase() ?? '';
    return /maestr|doctor|posgrado|mba|especializaci/i.test(carrera)
      ? 'POSGRADO / INVESTIGACIÓN'
      : 'LICENCIATURA / INGENIERÍA';
  });

  protected readonly programa = computed(
    () => this.usuario()?.carreraOArea?.trim() || 'Programa no registrado',
  );

  protected readonly facultad = computed(() => {
    const usuario = this.usuario();
    return usuario?.facultadOArea?.trim() || usuario?.carreraOArea?.trim() || 'Área no registrada';
  });

  protected readonly vigencia = computed(() => {
    const expiracion = this.credencialQr()?.fechaExpiracion;
    if (!expiracion) {
      return 'SIN VENCIMIENTO';
    }

    const fecha = new Date(expiracion);
    if (Number.isNaN(fecha.getTime())) {
      return 'SIN VENCIMIENTO';
    }

    return `${String(fecha.getDate()).padStart(2, '0')} ${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`;
  });

  protected readonly codigoBarras = computed(() => {
    const digitesMatricula = this.matricula().replace(/\D/g, '');
    if (digitesMatricula.length >= 6) {
      return digitesMatricula.slice(-12).padStart(12, '0');
    }

    const digitosUuid = (this.usuario()?.id ?? '').replace(/\D/g, '');
    return digitosUuid.slice(-12).padStart(12, '0') || '000000000000';
  });

  protected readonly barcode = computed(() => {
    const codigo = this.codigoBarras();
    const barras: BarraCodigo[] = [];
    let x = 0;

    barras.push({ x, ancho: 2 });
    x += 4;

    for (let indice = 0; indice < codigo.length; indice += 1) {
      const valor = codigo.charCodeAt(indice);
      const ancho = 1 + (valor % 3);
      const espacio = 1 + ((valor >> 1) % 3);

      barras.push({ x, ancho });
      x += ancho + espacio;
    }

    barras.push({ x, ancho: 2 });
    x += 4;

    return { barras, ancho: Math.max(x, 1) };
  });

  protected readonly prestamosActivos = computed(
    () => this.circulacion()?.prestamosActivos ?? this.prestamos().length,
  );

  protected readonly cupoMaximo = computed(
    () =>
      this.circulacion()?.cupoMaximo ??
      this.usuario()?.limiteLibros ??
      this.authUser()?.limiteLibros ??
      0,
  );

  protected readonly espaciosDisponibles = computed(
    () =>
      this.circulacion()?.espaciosDisponibles ??
      Math.max(0, this.cupoMaximo() - this.prestamosActivos()),
  );

  protected readonly diasPrestamo = computed(
    () => this.usuario()?.diasPrestamo ?? this.authUser()?.diasPrestamo ?? 0,
  );

  protected readonly porcentajeUso = computed(() => {
    const cupo = this.cupoMaximo();
    return cupo > 0 ? Math.min(100, Math.round((this.prestamosActivos() / cupo) * 100)) : 0;
  });

  protected readonly tieneMultas = computed(
    () => this.circulacion()?.tieneMultasPendientes ?? false,
  );

  protected readonly montoMultas = computed(() =>
    new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
    }).format(this.circulacion()?.montoMultasTotal ?? 0),
  );

  protected readonly shortcutLabel = computed(() => {
    if (typeof navigator === 'undefined') {
      return 'Ctrl+K';
    }

    return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl+K';
  });

  ngOnInit(): void {
    void this.cargar();
  }

  @HostListener('document:keydown', ['$event'])
  protected onAtajoBusqueda(event: KeyboardEvent): void {
    if (this.qrModalVisible()) {
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.buscador()?.nativeElement.focus();
    }
  }

  protected async cargar(): Promise<void> {
    this.qrCardDataUrl.set(null);
    this.qrModalDataUrl.set(null);
    this.fotoFallida.set(false);

    await this.credencialService.cargar();

    const token = this.credencialQr()?.qrTokenHash;
    if (!token) {
      return;
    }

    try {
      const [tarjeta, modal] = await Promise.all([
        this.carnetPdf.generarQrDataUrl(token, 360),
        this.carnetPdf.generarQrDataUrl(token, 720),
      ]);

      this.qrCardDataUrl.set(tarjeta);
      this.qrModalDataUrl.set(modal);
    } catch {
      this.messageService.add({
        severity: 'warn',
        summary: 'QR no disponible',
        detail: 'No fue posible generar el código QR de tu credencial. Intenta recargar la página.',
      });
    }
  }

  protected abrirQr(): void {
    this.qrModalVisible.set(true);
  }

  protected async descargarPdf(): Promise<void> {
    const usuario = this.usuario();
    const credencial = this.credencialQr();

    if (!usuario || !credencial || this.generandoPdf()) {
      return;
    }

    this.generandoPdf.set(true);
    try {
      await this.carnetPdf.generarCarnetLector(usuario, credencial);
      this.messageService.add({
        severity: 'success',
        summary: 'Credencial descargada',
        detail: 'El PDF oficial de tu credencial se generó correctamente.',
      });
    } catch {
      this.messageService.add({
        severity: 'error',
        summary: 'No se pudo generar el PDF',
        detail: 'Ocurrió un error al crear el documento. Intenta nuevamente.',
      });
    } finally {
      this.generandoPdf.set(false);
    }
  }

  protected formatearFecha(fechaIso: string): string {
    const fecha = new Date(fechaIso);
    if (Number.isNaN(fecha.getTime())) {
      return 'Fecha no disponible';
    }

    return `${String(fecha.getDate()).padStart(2, '0')} ${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`;
  }

  protected diasRestantesTexto(prestamo: PrestamoResumenLectorDto): string {
    if (prestamo.diasRestantes < 0) {
      return `Vencido hace ${Math.abs(prestamo.diasRestantes)} día(s)`;
    }
    if (prestamo.diasRestantes === 0) {
      return 'Vence hoy';
    }

    return `${prestamo.diasRestantes} día(s) restante(s)`;
  }

  protected irAlCatalogo(): void {
    const termino = this.terminoBusqueda().trim();
    void this.router.navigate(['/catalogo'], {
      queryParams: termino ? { q: termino } : {},
    });
  }
}
