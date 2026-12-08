import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  DestroyRef,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../../../core/auth/auth.service';
import { CopyLocationItemDto } from '../../../../core/api/models/copy-location-item-dto';
import { CreateBookInventoryDto } from '../../../../core/api/models/create-book-inventory-dto';
import type { CreatedBookBatchResponseDto } from '../../../../core/api/models/created-book-batch-response-dto';
import { BookCatalogService as InventoryCatalogService } from '../../../../core/services/book-catalog.service';
import { ThemeToggleComponent } from '../../../../shared/components/theme-toggle/theme-toggle.component';
import {
  OFFICIAL_BOOK_COVER_PLACEHOLDER,
  esPlaceholderPortadaLibro,
} from '../../../../shared/directives/book-cover-fallback.directive';
import { ArchivoUrlPipe } from '../../../../shared/pipes/archivo-url.pipe';
import { BarcodeScannerModalComponent } from '../../components/barcode-scanner-modal/barcode-scanner-modal.component';
import { IngestionSuccessDialogComponent } from '../../components/ingestion-success-dialog/ingestion-success-dialog.component';
import {
  type CoverModalMode,
  WebcamCoverModalComponent,
} from '../../components/webcam-cover-modal/webcam-cover-modal.component';
import {
  AutorDTO,
  CategoriaDTO,
  FormatoMaterial,
  ModoUbicacionLote,
  TipoAdquisicion,
  UbicacionEjemplarDTO,
} from '../../models/libro.model';
import { BookMetadataService, COSTO_MAXIMO_LIBRO } from '../../services/book-metadata.service';
import {
  UbicacionesInventarioService,
  claveUbicacion,
  etiquetaUbicacion,
  normalizarUbicacion,
} from '../../services/ubicaciones-inventario.service';
import { MostradorCirculacionService } from '../../../circulacion/services/mostrador-circulacion.service';

const MAX_COPIAS_LOTE = 100;
const MAX_TEXTO_UBICACION = 30;
const PATRON_CENTAVOS = /^\d+(?:\.\d{1,2})?$/;

const ETIQUETAS_TOAST: Record<'success' | 'info' | 'error', string> = {
  success: 'Éxito',
  info: 'Aviso',
  error: 'Error',
};

/** Costo por libro opcional: de $0 a $50,000 MXN con máximo 2 decimales. */
export function validarCostoLibro(control: AbstractControl): ValidationErrors | null {
  const valor: unknown = control.value;
  if (valor === null || valor === undefined || valor === '') {
    return null;
  }
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0 || numero > COSTO_MAXIMO_LIBRO) {
    return { costoFueraDeRango: true };
  }
  if (!PATRON_CENTAVOS.test(String(valor).trim())) {
    return { costoDecimales: true };
  }
  return null;
}

function cantidadValida(valor: unknown): number {
  const numero = Math.trunc(Number(valor));
  return Number.isFinite(numero) ? Math.min(MAX_COPIAS_LOTE, Math.max(1, numero)) : 1;
}

@Component({
  selector: 'app-book-ingestion-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    Ripple,
    BarcodeScannerModalComponent,
    WebcamCoverModalComponent,
    IngestionSuccessDialogComponent,
    ThemeToggleComponent,
    ArchivoUrlPipe,
  ],
  templateUrl: './book-ingestion-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown)': 'handleKeyboardShortcuts($event)',
  },
})
export class BookIngestionPageComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly metadataService = inject(BookMetadataService);
  private readonly inventoryCatalog = inject(InventoryCatalogService);
  private readonly mostradorCirculacion = inject(MostradorCirculacionService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly ubicaciones = inject(UbicacionesInventarioService);

  private readonly isbnField = viewChild<ElementRef<HTMLInputElement>>('isbnField');

  // Integración embebida dentro del dashboard con sidebar
  public readonly embedded = input<boolean>(false);
  public readonly returnToInventory = output<void>();

  constructor() {
    // Autofoco accesible (sin atributo autofocus) para pistolas lectoras HID.
    afterNextRender(() => this.isbnField()?.nativeElement.focus());
    this.destroyRef.onDestroy(() => this.clearToast());
  }

  // User session context
  protected readonly currentUser = this.authService.currentUser;

  // Reactivity State (Signals)
  protected readonly isbnInput = signal<string>('');
  protected readonly isLoading = signal<boolean>(false);
  protected readonly isSaving = signal<boolean>(false);
  protected readonly isManualMode = signal<boolean>(false);
  protected readonly apiStatus = signal<{
    source: string;
    latencyMs: number;
    error?: string;
  } | null>(null);
  protected readonly coverPreview = signal<string | null>(null);
  protected readonly coverPreviewFailed = signal<boolean>(false);
  protected readonly coverPreviewSrc = computed<string | null>(() => {
    const cover = this.coverPreview();
    if (!cover) {
      return null;
    }
    return this.coverPreviewFailed() ? OFFICIAL_BOOK_COVER_PLACEHOLDER : cover;
  });
  protected readonly authorsList = signal<AutorDTO[]>([]);

  // Modals state
  protected readonly showOpticalScannerModal = signal<boolean>(false);
  protected readonly showCoverModal = signal<boolean>(false);
  protected readonly coverModalMode = signal<CoverModalMode>('URL');
  protected readonly lastCreatedBatch = signal<CreatedBookBatchResponseDto | null>(null);

  // Notification banners
  protected readonly etiquetasToast = ETIQUETAS_TOAST;
  protected readonly toastMessage = signal<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Categories catalog
  protected readonly categorias: CategoriaDTO[] = this.metadataService.CATEGORIAS_DEFAULT;
  protected readonly costoMaximo = COSTO_MAXIMO_LIBRO;
  protected readonly etiquetaUbicacion = etiquetaUbicacion;

  // Ubicación del lote: misma para todos o individual por ejemplar.
  protected readonly modoUbicacion = signal<ModoUbicacionLote>('MISMA');

  // Reactive Main Form
  protected readonly bookForm: FormGroup = this.fb.group({
    isbn: [''],
    isbn10: [''],
    titulo: ['', [Validators.required, Validators.maxLength(255)]],
    subtitulo: ['', [Validators.maxLength(255)]],
    editorial: ['', [Validators.maxLength(120)]],
    anioPublicacion: [
      new Date().getFullYear(),
      [Validators.min(1000), Validators.max(new Date().getFullYear() + 1)],
    ],
    edicion: ['1ra Edición'],
    idioma: ['Español'],
    numeroPaginas: [null, [Validators.min(1)]],
    descripcion: [''],
    portadaUrl: [''],
    categoriaId: [7], // Software & Technology default
    extraidoDeApi: [false],

    // Cantidad y modalidad del material (RF-04 / RF-06)
    cantidadCopias: [1, [Validators.required, Validators.min(1), Validators.max(100)]],
    formato: ['FISICO' as FormatoMaterial, [Validators.required]],
    urlRecursoDigital: [''],

    // Costo de reposición por libro (RF-04): una sola vez por título.
    costoEstimado: [null as number | null, [validarCostoLibro]],

    // Physical Exemplar Induction (el código BTK-YYYY-XXXXXX lo genera el backend)
    signaturaTopografica: ['', [Validators.required]],
    pasillo: ['', [Validators.required, Validators.maxLength(MAX_TEXTO_UBICACION)]],
    estante: ['', [Validators.required, Validators.maxLength(MAX_TEXTO_UBICACION)]],
    nivelRepisa: ['', [Validators.maxLength(MAX_TEXTO_UBICACION)]],
    adquisicion: ['COMPRA' as TipoAdquisicion, [Validators.required]],
    donadorOProveedor: [''],
    ubicacionesEjemplares: this.fb.array<FormGroup>([]),
  });

  protected get ubicacionesEjemplares(): FormArray<FormGroup> {
    return this.bookForm.get('ubicacionesEjemplares') as FormArray<FormGroup>;
  }

  private readonly cantidadCopias = toSignal(this.bookForm.get('cantidadCopias')!.valueChanges, {
    initialValue: 1,
  });
  private readonly pasilloGeneral = toSignal(this.bookForm.get('pasillo')!.valueChanges, {
    initialValue: '',
  });

  protected readonly esLoteMultiple = computed(() => cantidadValida(this.cantidadCopias()) > 1);

  protected readonly estantesSugeridos = computed(() =>
    this.ubicaciones.estantesDe(String(this.pasilloGeneral() ?? '')),
  );

  /** Combinaciones existentes más usadas que no aparecen ya entre las recientes. */
  protected readonly ubicacionesFrecuentes = computed(() => {
    const recientes = new Set(this.ubicaciones.recientes().map(claveUbicacion));
    return this.ubicaciones
      .combinaciones()
      .filter((u) => !recientes.has(claveUbicacion(u)))
      .slice(0, 6);
  });

  ngOnInit(): void {
    void this.ubicaciones.cargar();
    this.bookForm
      .get('cantidadCopias')!
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.sincronizarUbicaciones());

    // Attempt loading saved draft if present
    const draft = this.metadataService.loadDraft();
    if (draft) {
      if (draft.isbnInput) this.isbnInput.set(draft.isbnInput);
      if (draft.isManualMode !== undefined) this.isManualMode.set(draft.isManualMode);
      if (draft.libro) {
        this.bookForm.patchValue(draft.libro);
        this.bookForm.patchValue({ formato: 'FISICO', urlRecursoDigital: '' });
        if (draft.libro.portadaUrl) {
          this.setCoverPreview(draft.libro.portadaUrl);
          if (!this.coverPreview()) {
            this.bookForm.patchValue({ portadaUrl: '' });
          }
        }
        if (draft.libro.autores) this.authorsList.set(draft.libro.autores);
      }
      if (draft.ejemplar) {
        this.bookForm.patchValue(draft.ejemplar);
      }
      if (draft.cantidadCopias !== undefined) {
        this.bookForm.patchValue({ cantidadCopias: draft.cantidadCopias });
      }
      if (draft.modoUbicacion === 'INDIVIDUAL' && cantidadValida(draft.cantidadCopias) > 1) {
        this.setModoUbicacion('INDIVIDUAL');
        (draft.ubicacionesEjemplares ?? []).forEach((ubicacion, index) => {
          this.ubicacionesEjemplares.at(index)?.patchValue(normalizarUbicacion(ubicacion));
        });
      }
      this.showToast('info', 'Borrador previo cargado automáticamente.');
    } else {
      // El alta siempre inicia sin autores ni ubicación precargados.
      this.authorsList.set([]);
    }
  }

  // Keyboard Shortcuts (F3, F7, F9, Ctrl+S)
  protected handleKeyboardShortcuts(event: KeyboardEvent): void {
    if (this.lastCreatedBatch() !== null) {
      return;
    }
    if (event.key === 'F7') {
      event.preventDefault();
      this.openOpticalScanner();
    } else if (event.key === 'F9') {
      event.preventDefault();
      this.onSubmit();
    } else if (event.key === 'F3') {
      event.preventDefault();
      this.navigateBack();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.saveDraft();
    }
  }

  // Search by ISBN
  protected onIsbnInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    this.isbnInput.set(target?.value ?? '');
  }

  protected consultarIsbn(): void {
    const raw = this.isbnInput().trim();
    if (!raw) {
      this.showToast('info', 'Ingresa un número de ISBN o código de barras para consultar.');
      return;
    }

    this.isLoading.set(true);
    this.apiStatus.set(null);

    this.metadataService.fetchByIsbn(raw).subscribe((result) => {
      this.isLoading.set(false);
      this.apiStatus.set({
        source: result.source,
        latencyMs: result.latencyMs,
        error: result.error,
      });

      if (result.data) {
        // Book metadata found successfully
        this.isManualMode.set(false);
        this.bookForm.patchValue({
          isbn: result.data.isbn || raw,
          isbn10: result.data.isbn10 || '',
          titulo: result.data.titulo,
          subtitulo: result.data.subtitulo || '',
          editorial: result.data.editorial || '',
          anioPublicacion: result.data.anioPublicacion || new Date().getFullYear(),
          edicion: result.data.edicion || '1ra Edición',
          idioma: result.data.idioma || 'Español',
          numeroPaginas: result.data.numeroPaginas || null,
          descripcion: result.data.descripcion || '',
          portadaUrl: result.data.portadaUrl || '',
          categoriaId: result.data.categoriaId || 7,
          extraidoDeApi: true,
        });
        if (result.data.costoEstimado != null) {
          this.bookForm.patchValue({ costoEstimado: result.data.costoEstimado });
        }

        this.setCoverPreview(result.data.portadaUrl || null);
        if (!this.coverPreview()) {
          this.bookForm.patchValue({ portadaUrl: '' });
        }
        if (result.data.autores && result.data.autores.length > 0) {
          this.authorsList.set(result.data.autores);
        }

        this.autoSuggestSignatura();
        this.showToast('success', `Metadatos encontrados exitosamente desde ${result.source}`);
      } else {
        // Fallback to Manual Entry Mode
        this.isManualMode.set(true);
        this.bookForm.patchValue({
          isbn: raw,
          extraidoDeApi: false,
        });
        if (result.source === 'Servicio de metadatos') {
          this.showToast(
            'error',
            `No se pudo consultar el servicio de metadatos: ${result.error ?? 'error desconocido'}. Puedes continuar con la captura manual.`,
          );
        } else {
          this.showToast(
            'info',
            'No se encontraron metadatos para el ISBN ingresado. Se ha habilitado la captura manual.',
          );
        }
      }
    });
  }

  // Author List Management
  protected addAuthor(nameInput: HTMLInputElement): void {
    const name = nameInput.value.trim();
    if (!name) return;

    const currentList = this.authorsList();
    const isFirst = currentList.length === 0;

    this.authorsList.set([
      ...currentList,
      { nombreCompleto: name, esPrincipal: isFirst, rol: 'Autor' },
    ]);
    nameInput.value = '';
    this.autoSuggestSignatura();
  }

  protected removeAuthor(index: number): void {
    const current = [...this.authorsList()];
    current.splice(index, 1);
    if (current.length > 0 && !current.some((a) => a.esPrincipal)) {
      current[0].esPrincipal = true;
    }
    this.authorsList.set(current);
    this.autoSuggestSignatura();
  }

  protected setPrimaryAuthor(index: number): void {
    const updated = this.authorsList().map((author, i) => ({
      ...author,
      esPrincipal: i === index,
    }));
    this.authorsList.set(updated);
    this.autoSuggestSignatura();
  }

  // Signatura Suggestion Generator
  protected autoSuggestSignatura(): void {
    const catId = this.bookForm.get('categoriaId')?.value;
    const cat = this.categorias.find((c) => c.id === catId);
    const dewey = cat ? cat.codigoDewey : '000';
    const primaryAuthor = this.authorsList().find((a) => a.esPrincipal)?.nombreCompleto || 'AUT';
    const title = this.bookForm.get('titulo')?.value || '';

    const suggested = this.metadataService.generateSuggestedSignatura(dewey, primaryAuthor, title);
    this.bookForm.patchValue({ signaturaTopografica: suggested });
  }

  // Ubicaciones del lote
  protected setModoUbicacion(modo: ModoUbicacionLote): void {
    if (modo === 'INDIVIDUAL' && !this.esLoteMultiple()) {
      return;
    }
    if (modo === this.modoUbicacion()) {
      return;
    }

    const general = ['pasillo', 'estante', 'nivelRepisa'].map((c) => this.bookForm.get(c)!);
    if (modo === 'INDIVIDUAL') {
      this.modoUbicacion.set('INDIVIDUAL');
      this.sincronizarUbicaciones();
      this.ubicacionesEjemplares.enable();
      general.forEach((control) => control.disable());
    } else {
      const primera = this.ubicacionesEjemplares.at(0)?.getRawValue() as
        UbicacionEjemplarDTO | undefined;
      this.modoUbicacion.set('MISMA');
      general.forEach((control) => control.enable());
      if (primera) {
        this.bookForm.patchValue(this.formatoFila(primera));
      }
      this.ubicacionesEjemplares.clear();
    }
  }

  /** Aplica una ubicación sugerida: a los campos generales o a todos los ejemplares. */
  protected aplicarUbicacion(ubicacion: UbicacionEjemplarDTO): void {
    const valor = this.formatoFila(ubicacion);
    if (this.modoUbicacion() === 'INDIVIDUAL') {
      this.ubicacionesEjemplares.controls.forEach((fila) => fila.patchValue(valor));
      this.ubicacionesEjemplares.markAsDirty();
    } else {
      this.bookForm.patchValue(valor);
      this.bookForm.get('pasillo')?.markAsDirty();
    }
  }

  protected copiarPrimeraATodos(): void {
    const primera = this.ubicacionesEjemplares.at(0)?.getRawValue() as
      UbicacionEjemplarDTO | undefined;
    if (!primera) return;
    this.ubicacionesEjemplares.controls
      .slice(1)
      .forEach((fila) => fila.patchValue(this.formatoFila(primera)));
  }

  protected copiarDeAnterior(index: number): void {
    const anterior = this.ubicacionesEjemplares.at(index - 1)?.getRawValue() as
      UbicacionEjemplarDTO | undefined;
    if (!anterior) return;
    this.ubicacionesEjemplares.at(index)?.patchValue(this.formatoFila(anterior));
  }

  protected limpiarUbicacion(): void {
    const vacia = { pasillo: '', estante: '', nivelRepisa: '' };
    this.bookForm.patchValue(vacia);
    this.ubicacionesEjemplares.controls.forEach((fila) => fila.reset(vacia));
    for (const control of ['pasillo', 'estante', 'nivelRepisa']) {
      this.bookForm.get(control)?.markAsUntouched();
    }
  }

  protected estantesDeFila(index: number): string[] {
    const pasillo = String(this.ubicacionesEjemplares.at(index)?.get('pasillo')?.value ?? '');
    return this.ubicaciones.estantesDe(pasillo);
  }

  protected filaInvalida(index: number, campo: 'pasillo' | 'estante' | 'nivelRepisa'): boolean {
    const control = this.ubicacionesEjemplares.at(index)?.get(campo);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  /** Mantiene una fila de ubicación por ejemplar mientras el modo individual está activo. */
  private sincronizarUbicaciones(): void {
    const cantidad = cantidadValida(this.bookForm.get('cantidadCopias')?.value);
    if (this.modoUbicacion() !== 'INDIVIDUAL') {
      return;
    }
    if (cantidad <= 1) {
      this.setModoUbicacion('MISMA');
      return;
    }

    const filas = this.ubicacionesEjemplares;
    while (filas.length > cantidad) {
      filas.removeAt(filas.length - 1);
    }
    while (filas.length < cantidad) {
      const previa = filas.length
        ? (filas.at(filas.length - 1).getRawValue() as UbicacionEjemplarDTO)
        : this.ubicacionGeneral();
      filas.push(this.crearFilaUbicacion(previa));
    }
  }

  private crearFilaUbicacion(ubicacion: UbicacionEjemplarDTO): FormGroup {
    const valor = this.formatoFila(ubicacion);
    return this.fb.group({
      pasillo: [valor.pasillo, [Validators.required, Validators.maxLength(MAX_TEXTO_UBICACION)]],
      estante: [valor.estante, [Validators.required, Validators.maxLength(MAX_TEXTO_UBICACION)]],
      nivelRepisa: [valor.nivelRepisa, [Validators.maxLength(MAX_TEXTO_UBICACION)]],
    });
  }

  private ubicacionGeneral(): UbicacionEjemplarDTO {
    const raw = this.bookForm.getRawValue() as Record<string, unknown>;
    return {
      pasillo: String(raw['pasillo'] ?? ''),
      estante: String(raw['estante'] ?? ''),
      nivelRepisa: String(raw['nivelRepisa'] ?? ''),
    };
  }

  private formatoFila(ubicacion: UbicacionEjemplarDTO): Required<UbicacionEjemplarDTO> {
    const limpia = normalizarUbicacion(ubicacion);
    return {
      pasillo: limpia.pasillo,
      estante: limpia.estante,
      nivelRepisa: limpia.nivelRepisa ?? '',
    };
  }

  /** Ubicaciones finales del lote, una por ejemplar cuando el modo es individual. */
  private ubicacionesCapturadas(): UbicacionEjemplarDTO[] {
    if (this.modoUbicacion() === 'INDIVIDUAL' && this.esLoteMultiple()) {
      return this.ubicacionesEjemplares.controls.map((fila) =>
        normalizarUbicacion(fila.getRawValue() as UbicacionEjemplarDTO),
      );
    }
    return [normalizarUbicacion(this.ubicacionGeneral())];
  }

  // Covers Handling
  protected onCoverSelected(url: string): void {
    this.coverPreviewFailed.set(false);
    this.coverPreview.set(url);
    this.bookForm.patchValue({ portadaUrl: url });
    this.showCoverModal.set(false);
    this.showToast('success', 'Portada de libro asignada correctamente.');
  }

  protected onCoverPreviewError(): void {
    if (this.coverPreviewFailed()) {
      return;
    }
    this.coverPreviewFailed.set(true);
    this.bookForm.patchValue({ portadaUrl: '' });
  }

  protected onCoverPreviewLoad(event: Event): void {
    if (this.coverPreviewFailed()) {
      return;
    }
    const img = event.target as HTMLImageElement | null;
    if (img && img.naturalWidth <= 1) {
      this.onCoverPreviewError();
    }
  }

  protected removeCover(): void {
    this.coverPreview.set(null);
    this.coverPreviewFailed.set(false);
    this.bookForm.patchValue({ portadaUrl: '' });
  }

  private setCoverPreview(url: string | null): void {
    this.coverPreviewFailed.set(false);
    this.coverPreview.set(url && !esPlaceholderPortadaLibro(url) ? url : null);
  }

  protected onScannedIsbn(isbn: string): void {
    this.isbnInput.set(isbn);
    this.showOpticalScannerModal.set(false);
    this.showToast('info', `Código detectado: ${isbn}. Consultando metadatos...`);
    this.consultarIsbn();
  }

  // Clear Form
  protected limpiarFormulario(): void {
    if (confirm('¿Desea limpiar todos los campos del formulario?')) {
      this.resetForm(false);
      this.metadataService.clearDraft();
      this.showToast('info', 'Formulario reiniciado correctamente.');
    }
  }

  /** Reinicia el alta; tras guardar conserva la última ubicación para el siguiente título. */
  private resetForm(conservarUbicacion: boolean): void {
    const ultima = conservarUbicacion
      ? this.formatoFila(this.ubicacionesCapturadas()[0] ?? this.ubicacionGeneral())
      : { pasillo: '', estante: '', nivelRepisa: '' };
    this.setModoUbicacion('MISMA');
    this.isbnInput.set('');
    this.bookForm.reset({
      isbn: '',
      isbn10: '',
      titulo: '',
      subtitulo: '',
      editorial: '',
      anioPublicacion: new Date().getFullYear(),
      edicion: '1ra Edición',
      idioma: 'Español',
      numeroPaginas: null,
      descripcion: '',
      portadaUrl: '',
      categoriaId: 7,
      extraidoDeApi: false,
      cantidadCopias: 1,
      formato: 'FISICO' as FormatoMaterial,
      urlRecursoDigital: '',
      signaturaTopografica: '',
      ...ultima,
      adquisicion: 'COMPRA',
      costoEstimado: null,
      donadorOProveedor: '',
    });
    this.coverPreview.set(null);
    this.coverPreviewFailed.set(false);
    this.authorsList.set([]);
    this.isManualMode.set(false);
    this.apiStatus.set(null);
  }

  // Save Draft
  protected saveDraft(): void {
    const rawVal = this.bookForm.getRawValue();
    const saved = this.metadataService.saveDraft({
      libro: {
        isbn: rawVal.isbn,
        isbn10: rawVal.isbn10,
        titulo: rawVal.titulo,
        subtitulo: rawVal.subtitulo,
        autores: this.authorsList(),
        editorial: rawVal.editorial,
        anioPublicacion: rawVal.anioPublicacion,
        edicion: rawVal.edicion,
        idioma: rawVal.idioma,
        numeroPaginas: rawVal.numeroPaginas,
        descripcion: rawVal.descripcion,
        portadaUrl: this.coverPreviewFailed() ? '' : this.coverPreview() || '',
        categoriaId: rawVal.categoriaId,
        formato: 'FISICO' as FormatoMaterial,
        urlRecursoDigital: '',
        extraidoDeApi: rawVal.extraidoDeApi,
        costoEstimado: rawVal.costoEstimado,
      },
      ejemplar: {
        signaturaTopografica: rawVal.signaturaTopografica,
        pasillo: rawVal.pasillo,
        estante: rawVal.estante,
        nivelRepisa: rawVal.nivelRepisa,
        adquisicion: rawVal.adquisicion,
        donadorOProveedor: rawVal.donadorOProveedor,
      },
      isbnInput: this.isbnInput(),
      isManualMode: this.isManualMode(),
      cantidadCopias: Number(rawVal.cantidadCopias) || 1,
      modoUbicacion: this.modoUbicacion(),
      ubicacionesEjemplares:
        this.modoUbicacion() === 'INDIVIDUAL' ? this.ubicacionesCapturadas() : undefined,
    });

    if (saved) {
      this.showToast('success', 'Borrador guardado en memoria local [Ctrl+S].');
    }
  }

  // Submit & Register
  protected async onSubmit(): Promise<void> {
    if (this.isSaving()) return;

    if (this.bookForm.invalid) {
      this.bookForm.markAllAsTouched();
      this.showToast(
        'error',
        this.bookForm.get('costoEstimado')?.invalid
          ? `El costo por libro debe estar entre $0.00 y $${COSTO_MAXIMO_LIBRO.toLocaleString('es-MX')}.00 con máximo 2 decimales.`
          : 'Por favor completa los campos obligatorios del formulario (*).',
      );
      return;
    }

    const val = this.bookForm.getRawValue();
    const categoriaId = Number(val.categoriaId);
    const categoria = this.categorias.find((c) => c.id === categoriaId)?.nombre ?? null;
    const autores = this.authorsList()
      .map((a) => a.nombreCompleto.trim())
      .filter((name) => name.length > 0);

    const cantidadCopias = cantidadValida(val.cantidadCopias);
    const ubicacionesLote = this.ubicacionesCapturadas();
    const individual = this.modoUbicacion() === 'INDIVIDUAL' && cantidadCopias > 1;
    const ubicacionGeneral = ubicacionesLote[0];
    const costo = val.costoEstimado;
    const costoEstimado =
      costo === null || costo === undefined || costo === '' ? null : Number(costo).toFixed(2);

    const dto: CreateBookInventoryDto = {
      titulo: (val.titulo as string).trim(),
      autor: autores.length > 0 ? autores.join(', ') : 'Autor Desconocido',
      signaturaTopografica: (val.signaturaTopografica as string).trim(),
      ...(individual
        ? {
            ubicacionesEjemplares: ubicacionesLote.map((u): CopyLocationItemDto => ({
              pasillo: u.pasillo,
              estante: u.estante,
              nivelRepisa: u.nivelRepisa ?? null,
            })),
          }
        : {
            pasillo: ubicacionGeneral.pasillo,
            estante: ubicacionGeneral.estante,
            nivelRepisa: ubicacionGeneral.nivelRepisa ?? null,
          }),
      adquisicion: val.adquisicion as TipoAdquisicion,
      cantidadCopias,
      isbn: val.isbn ? this.metadataService.cleanIsbn(val.isbn as string) : null,
      subtitulo: val.subtitulo || null,
      editorial: val.editorial || null,
      anioPublicacion: val.anioPublicacion || null,
      edicion: val.edicion || null,
      idioma: val.idioma || 'Español',
      numeroPaginas: val.numeroPaginas || null,
      descripcion: val.descripcion || null,
      portadaUrl: this.coverPreviewFailed() ? null : this.coverPreview() || null,
      categoria,
      formato: 'FISICO' as FormatoMaterial,
      urlRecursoDigital: null,
      costoEstimado,
      donadorOProveedor: val.donadorOProveedor || null,
      observacionesCondicion: null,
      extraidoDeApi: Boolean(val.extraidoDeApi),
    };

    this.isSaving.set(true);
    try {
      const response = await this.inventoryCatalog.registerBookInventory(dto);

      if (!response) {
        this.showToast(
          'error',
          this.inventoryCatalog.error() ??
            'No fue posible guardar el libro en el inventario. Intenta nuevamente.',
        );
        return;
      }

      const codigosLista = response.copies.map((copy) => copy.codigoInventario);
      const precioRegistrado = Number(val.costoEstimado);
      if (Number.isFinite(precioRegistrado) && precioRegistrado > 0) {
        this.mostradorCirculacion.guardarPrecioLibroLocal(precioRegistrado, {
          libroId: response.book.id,
          isbn: response.book.isbn,
          codigosInventario: codigosLista,
        });
      }

      this.ubicaciones.registrarUso(ubicacionesLote);
      void this.ubicaciones.cargar(true);
      this.metadataService.clearDraft();
      this.clearToast();
      this.resetForm(true);
      this.lastCreatedBatch.set(response);

      // Refresca el inventario compartido para que el nuevo título aparezca de inmediato.
      this.inventoryCatalog.setPage(1);
      await this.inventoryCatalog.loadFromApi();
    } finally {
      this.isSaving.set(false);
    }
  }

  protected adjustCopies(delta: number): void {
    const actual = Number(this.bookForm.get('cantidadCopias')?.value) || 1;
    const siguiente = Math.min(MAX_COPIAS_LOTE, Math.max(1, actual + delta));
    this.bookForm.patchValue({ cantidadCopias: siguiente });
  }

  // Modals & Navigation
  protected openOpticalScanner(): void {
    this.showOpticalScannerModal.set(true);
  }

  protected openCoverModal(mode: CoverModalMode = 'URL'): void {
    this.coverModalMode.set(mode);
    this.showCoverModal.set(true);
  }

  protected onCerrarDialogoExito(): void {
    this.lastCreatedBatch.set(null);
    this.isbnField()?.nativeElement.focus();
  }

  protected onIrAlInventarioDesdeDialogo(): void {
    this.lastCreatedBatch.set(null);
    this.navigateBack();
  }

  protected navigateBack(): void {
    if (this.embedded()) {
      this.returnToInventory.emit();
    } else {
      const user = this.currentUser();
      this.router.navigate([this.authService.getRedirectUrlForRole(user?.rol)]);
    }
  }

  protected showToast(type: 'success' | 'info' | 'error', text: string): void {
    this.clearToast();
    this.toastMessage.set({ type, text });
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
      this.toastTimer = null;
    }, 6000);
  }

  private clearToast(): void {
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastMessage.set(null);
  }
}
