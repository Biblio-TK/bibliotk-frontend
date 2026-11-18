import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Ripple } from 'primeng/ripple';
import type { PrestamoResumenLectorDto } from '../../core/api/models/prestamo-resumen-lector-dto';
import { AuthService } from '../../core/auth/auth.service';
import { CarnetPdfService } from '../usuarios/services/carnet-pdf.service';
import { MiCredencialService } from './services/mi-credencial.service';

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

@Component({
  selector: 'app-lector-dashboard',
  standalone: true,
  imports: [RouterLink, Ripple],
  templateUrl: './lector-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LectorDashboardComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly credencial = inject(MiCredencialService);
  private readonly carnetPdf = inject(CarnetPdfService);

  protected readonly user = this.authService.currentUser;
  protected readonly expediente = this.credencial.credencial;
  protected readonly prestamos = this.credencial.prestamos;
  protected readonly loading = this.credencial.loading;
  protected readonly error = this.credencial.error;
  protected readonly qrDataUrl = signal<string | null>(null);
  protected readonly currentYear = new Date().getFullYear();

  protected readonly circulacion = computed(() => this.expediente()?.estadoCirculacion ?? null);
  protected readonly credencialQr = computed(() => this.expediente()?.credencialQr ?? null);
  protected readonly prestamosActivos = computed(
    () => this.circulacion()?.prestamosActivos ?? this.prestamos().length,
  );
  protected readonly cupoMaximo = computed(
    () => this.circulacion()?.cupoMaximo ?? this.user()?.limiteLibros ?? 0,
  );
  protected readonly diasPrestamo = computed(
    () => this.expediente()?.usuario.diasPrestamo ?? this.user()?.diasPrestamo ?? 0,
  );
  protected readonly tieneMultas = computed(
    () => this.circulacion()?.tieneMultasPendientes ?? false,
  );
  protected readonly montoMultas = computed(() =>
    new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
    }).format(this.circulacion()?.montoMultasTotal ?? 0),
  );

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    await this.credencial.cargar();

    const token = this.credencialQr()?.qrTokenHash;
    if (!token) {
      this.qrDataUrl.set(null);
      return;
    }

    try {
      this.qrDataUrl.set(await this.carnetPdf.generarQrDataUrl(token, 240));
    } catch {
      this.qrDataUrl.set(null);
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

  protected onLogout(): void {
    this.authService.logout();
  }
}
