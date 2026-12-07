import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { Ripple } from 'primeng/ripple';
import { AuthService } from '../../../../core/auth/auth.service';
import { CreateBookInventoryDto } from '../../../../core/api/models/create-book-inventory-dto';
import { BookCatalogService as InventoryCatalogService } from '../../../../core/services/book-catalog.service';
import { ThemeToggleComponent } from '../../../../shared/components/theme-toggle/theme-toggle.component';
import { ArchivoUrlPipe } from '../../../../shared/pipes/archivo-url.pipe';
import { BarcodeScannerModalComponent } from '../../components/barcode-scanner-modal/barcode-scanner-modal.component';
import {
  type CoverModalMode,
  WebcamCoverModalComponent,
} from '../../components/webcam-cover-modal/webcam-cover-modal.component';
import { AutorDTO, CategoriaDTO, FormatoMaterial, TipoAdquisicion } from '../../models/libro.model';
import { BookMetadataService } from '../../services/book-metadata.service';
import { MostradorCirculacionService } from '../../../circulacion/services/mostrador-circulacion.service';

@Component({
  selector: 'app-book-ingestion-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    Ripple,
    BarcodeScannerModalComponent,
    WebcamCoverModalComponent,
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

  private readonly isbnField = viewChild<ElementRef<HTMLInputElement>>('isbnField');

  // Integración embebida dentro del dashboard con sidebar
  public readonly embedded = input<boolean>(false);
  public readonly returnToInventory = output<void>();

  constructor() {
    // Autofoco accesible (sin atributo autofocus) para pistolas lectoras HID.
    afterNextRender(() => this.isbnField()?.nativeElement.focus());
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
  protected readonly authorsList = signal<AutorDTO[]>([]);

  // Modals state
  protected readonly showOpticalScannerModal = signal<boolean>(false);
  protected readonly showCoverModal = signal<boolean>(false);
  protected readonly coverModalMode = signal<CoverModalMode>('URL');

  // Notification banners
  protected readonly toastMessage = signal<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Categories catalog
  protected readonly categorias: CategoriaDTO[] = this.metadataService.CATEGORIAS_DEFAULT;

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

    // Physical Exemplar Induction
    codigoInventario: [this.metadataService.generateInventoryCode(), [Validators.required]],
    signaturaTopografica: ['', [Validators.required]],
    pasillo: ['', [Validators.required]],
    estante: ['', [Validators.required]],
    nivelRepisa: [''],
    adquisicion: ['COMPRA' as TipoAdquisicion, [Validators.required]],
    costoEstimado: [null, [Validators.min(0)]],
    donadorOProveedor: [''],
  });

  ngOnInit(): void {
    // Attempt loading saved draft if present
    const draft = this.metadataService.loadDraft();
    if (draft) {
      if (draft.isbnInput) this.isbnInput.set(draft.isbnInput);
      if (draft.isManualMode !== undefined) this.isManualMode.set(draft.isManualMode);
      if (draft.libro) {
        this.bookForm.patchValue(draft.libro);
        this.bookForm.patchValue({ formato: 'FISICO', urlRecursoDigital: '' });
        if (draft.libro.portadaUrl) this.coverPreview.set(draft.libro.portadaUrl);
        if (draft.libro.autores) this.authorsList.set(draft.libro.autores);
      }
      if (draft.ejemplar) {
        this.bookForm.patchValue(draft.ejemplar);
      }
      if (draft.cantidadCopias !== undefined) {
        this.bookForm.patchValue({ cantidadCopias: draft.cantidadCopias });
      }
      this.showToast('info', 'Borrador previo cargado automáticamente.');
    } else {
      // El alta siempre inicia sin autores ni ubicación precargados.
      this.authorsList.set([]);
    }
  }

  // Keyboard Shortcuts (F3, F7, F9, Ctrl+S)
  protected handleKeyboardShortcuts(event: KeyboardEvent): void {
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

        if (result.data.portadaUrl) {
          this.coverPreview.set(result.data.portadaUrl);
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

  protected regenerateInventoryCode(): void {
    const newCode = this.metadataService.generateInventoryCode();
    this.bookForm.patchValue({ codigoInventario: newCode });
  }

  // Covers Handling
  protected onCoverSelected(url: string): void {
    this.coverPreview.set(url);
    this.bookForm.patchValue({ portadaUrl: url });
    this.showCoverModal.set(false);
    this.showToast('success', 'Portada de libro asignada correctamente.');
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
      this.resetForm();
      this.metadataService.clearDraft();
      this.showToast('info', 'Formulario reiniciado correctamente.');
    }
  }

  private resetForm(): void {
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
      codigoInventario: this.metadataService.generateInventoryCode(),
      signaturaTopografica: '',
      pasillo: '',
      estante: '',
      nivelRepisa: '',
      adquisicion: 'COMPRA',
      costoEstimado: null,
      donadorOProveedor: '',
    });
    this.coverPreview.set(null);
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
        portadaUrl: this.coverPreview() || '',
        categoriaId: rawVal.categoriaId,
        formato: 'FISICO' as FormatoMaterial,
        urlRecursoDigital: '',
        extraidoDeApi: rawVal.extraidoDeApi,
      },
      ejemplar: {
        codigoInventario: rawVal.codigoInventario,
        signaturaTopografica: rawVal.signaturaTopografica,
        pasillo: rawVal.pasillo,
        estante: rawVal.estante,
        nivelRepisa: rawVal.nivelRepisa,
        adquisicion: rawVal.adquisicion,
        costoEstimado: rawVal.costoEstimado,
        donadorOProveedor: rawVal.donadorOProveedor,
      },
      isbnInput: this.isbnInput(),
      isManualMode: this.isManualMode(),
      cantidadCopias: Number(rawVal.cantidadCopias) || 1,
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
      this.showToast('error', 'Por favor completa los campos obligatorios del formulario (*).');
      return;
    }

    const val = this.bookForm.getRawValue();
    const categoriaId = Number(val.categoriaId);
    const categoria = this.categorias.find((c) => c.id === categoriaId)?.nombre ?? null;
    const autores = this.authorsList()
      .map((a) => a.nombreCompleto.trim())
      .filter((name) => name.length > 0);

    const dto: CreateBookInventoryDto = {
      titulo: (val.titulo as string).trim(),
      autor: autores.length > 0 ? autores.join(', ') : 'Autor Desconocido',
      signaturaTopografica: (val.signaturaTopografica as string).trim(),
      pasillo: (val.pasillo as string).trim(),
      estante: (val.estante as string).trim(),
      adquisicion: val.adquisicion as TipoAdquisicion,
      cantidadCopias: Number(val.cantidadCopias) || 1,
      isbn: val.isbn ? this.metadataService.cleanIsbn(val.isbn as string) : null,
      subtitulo: val.subtitulo || null,
      editorial: val.editorial || null,
      anioPublicacion: val.anioPublicacion || null,
      edicion: val.edicion || null,
      idioma: val.idioma || 'Español',
      numeroPaginas: val.numeroPaginas || null,
      descripcion: val.descripcion || null,
      portadaUrl: this.coverPreview() || null,
      categoria,
      formato: 'FISICO' as FormatoMaterial,
      urlRecursoDigital: null,
      nivelRepisa: val.nivelRepisa || null,
      costoEstimado: val.costoEstimado != null ? String(val.costoEstimado) : null,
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

      const codigos = codigosLista.join(', ');
      this.metadataService.clearDraft();
      this.showToast(
        'success',
        `¡Material "${response.book.titulo}" registrado en el inventario! Código(s): ${codigos}`,
      );
      this.resetForm();

      // Refresca el inventario compartido para que el nuevo título aparezca de inmediato.
      this.inventoryCatalog.setPage(1);
      await this.inventoryCatalog.loadFromApi();

      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      this.isSaving.set(false);
    }
  }

  protected adjustCopies(delta: number): void {
    const actual = Number(this.bookForm.get('cantidadCopias')?.value) || 1;
    const siguiente = Math.min(100, Math.max(1, actual + delta));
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

  protected navigateBack(): void {
    if (this.embedded()) {
      this.returnToInventory.emit();
    } else {
      const user = this.currentUser();
      this.router.navigate([this.authService.getRedirectUrlForRole(user?.rol)]);
    }
  }

  protected showToast(type: 'success' | 'info' | 'error', text: string): void {
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
    }
    this.toastMessage.set({ type, text });
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
      this.toastTimer = null;
    }, 6000);
  }
}
