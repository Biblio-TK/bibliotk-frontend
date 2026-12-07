import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { BookCardComponent } from '../../shared/components/book-card/book-card.component';
import { SiteNavbarComponent } from '../../shared/components/site-navbar/site-navbar.component';
import {
  ETIQUETAS_DISPONIBILIDAD,
  EtiquetaDisponibilidad,
  LibroCatalogo,
  LibroRecomendado,
  OrdenCatalogo,
} from './models/libro-catalogo';
import { CatalogoPublicoService } from './services/catalogo-publico.service';

const ESPERA_BUSQUEDA_MS = 350;
const MAX_CATEGORIAS_ESCRITORIO = 5;
const MAX_CATEGORIAS_TABLET = 3;

interface FiltroActivo {
  id: 'categoria' | 'disponibilidad' | 'orden';
  etiqueta: string;
  valor: string;
}

/** Catálogo público (RF-11 a RF-13): cualquiera ve libros, disponibilidad y ubicación. */
@Component({
  selector: 'app-catalogo',
  standalone: true,
  imports: [BookCardComponent, SiteNavbarComponent],
  templateUrl: './catalogo.component.html',
  styleUrl: './catalogo.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogoComponent implements OnInit {
  protected readonly catalogo = inject(CatalogoPublicoService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  /** Término (recortado) de la última búsqueda enviada al servidor. */
  private ultimoTermino = '';
  private readonly campoBusqueda = viewChild<ElementRef<HTMLInputElement>>('campo');

  protected readonly usuario = this.auth.currentUser;
  protected readonly recomendados = signal<LibroRecomendado[]>([]);
  protected readonly filtrosAbiertosMovil = signal(false);
  protected readonly maxCategoriasTablet = MAX_CATEGORIAS_TABLET;
  protected readonly mostrarTodasCategorias = signal(false);

  protected readonly ordenes: { valor: OrdenCatalogo; texto: string }[] = [
    { valor: 'RELEVANCIA', texto: 'Relevancia' },
    { valor: 'TITULO_ASC', texto: 'Título (A-Z)' },
    { valor: 'ANIO_DESC', texto: 'Año más reciente' },
    { valor: 'MAS_RECIENTES', texto: 'Recién agregados' },
  ];
  protected readonly disponibilidades: { valor: EtiquetaDisponibilidad; texto: string }[] = (
    Object.keys(ETIQUETAS_DISPONIBILIDAD) as EtiquetaDisponibilidad[]
  ).map((valor) => ({ valor, texto: ETIQUETAS_DISPONIBILIDAD[valor] }));
  protected readonly esqueletos = [1, 2, 3, 4, 5, 6, 7, 8];

  protected readonly totalLibros = computed(() =>
    this.catalogo.categorias().reduce((suma, categoria) => suma + categoria.totalLibros, 0),
  );

  protected readonly categoriasOrdenadas = computed(() =>
    [...this.catalogo.categorias()].sort((a, b) => {
      const diferencia = b.totalLibros - a.totalLibros;
      if (diferencia !== 0) {
        return diferencia;
      }
      return a.nombre.localeCompare(b.nombre, 'es');
    }),
  );

  protected readonly categoriasVisibles = computed(() => {
    const ordenadas = this.categoriasOrdenadas();
    if (this.mostrarTodasCategorias()) {
      return ordenadas;
    }

    const iniciales = ordenadas.slice(0, MAX_CATEGORIAS_ESCRITORIO);
    const activaId = this.catalogo.categoriaId();
    if (activaId !== null && !iniciales.some((categoria) => categoria.id === activaId)) {
      const activa = ordenadas.find((categoria) => categoria.id === activaId);
      if (activa) {
        return [...iniciales.slice(0, MAX_CATEGORIAS_ESCRITORIO - 1), activa];
      }
    }

    return iniciales;
  });

  protected readonly hayMasCategoriasEscritorio = computed(
    () => this.categoriasOrdenadas().length > MAX_CATEGORIAS_ESCRITORIO,
  );

  protected readonly hayMasCategoriasTablet = computed(
    () => this.categoriasOrdenadas().length > MAX_CATEGORIAS_TABLET,
  );
  protected readonly rango = computed(() => {
    const meta = this.catalogo.meta();
    if (!meta || meta.totalItems === 0) {
      return null;
    }
    const desde = (meta.page - 1) * meta.limit + 1;
    return {
      desde,
      hasta: Math.min(meta.page * meta.limit, meta.totalItems),
      total: meta.totalItems,
    };
  });
  /** Término recortado que muestra el resumen de resultados. */
  protected readonly terminoBuscado = computed(() => this.catalogo.busqueda().trim());
  protected readonly filtrosActivos = computed<FiltroActivo[]>(() => {
    const lista: FiltroActivo[] = [];
    const categoriaId = this.catalogo.categoriaId();
    if (categoriaId !== null) {
      const nombre =
        this.catalogo.categorias().find((c) => c.id === categoriaId)?.nombre ?? 'Categoría';
      lista.push({ id: 'categoria', etiqueta: 'Categoría', valor: nombre });
    }
    const disponibilidad = this.catalogo.disponibilidad();
    if (disponibilidad !== null) {
      lista.push({
        id: 'disponibilidad',
        etiqueta: 'Disponibilidad',
        valor: ETIQUETAS_DISPONIBILIDAD[disponibilidad],
      });
    }
    const orden = this.catalogo.orden();
    if (orden !== 'RELEVANCIA') {
      const texto = this.ordenes.find((o) => o.valor === orden)?.texto ?? orden;
      lista.push({ id: 'orden', etiqueta: 'Orden', valor: texto });
    }
    return lista;
  });
  protected readonly hayFiltros = computed(
    () =>
      this.catalogo.busqueda().trim() !== '' ||
      this.catalogo.categoriaId() !== null ||
      this.catalogo.disponibilidad() !== null ||
      this.catalogo.orden() !== 'RELEVANCIA',
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelarEspera());
  }

  ngOnInit(): void {
    // Los filtros viven en el servicio: al volver de una ficha se conservan todos.
    // Una búsqueda que llega en ?q= (p. ej. desde la landing) empieza desde cero.
    // Si ?q= coincide con la búsqueda conservada (p. ej. al volver de una ficha), se respeta todo.
    const termino = this.route.snapshot.queryParamMap.get('q')?.trim();
    if (termino && termino !== this.catalogo.busqueda().trim()) {
      this.reiniciarFiltros();
      this.catalogo.busqueda.set(termino);
    }
    this.ultimoTermino = this.catalogo.busqueda().trim();
    if (this.ultimoTermino !== (termino ?? '')) {
      this.sincronizarUrl();
    }
    void this.catalogo.cargar();
    void this.catalogo.cargarCategorias();
    void this.cargarRecomendaciones();
  }

  protected escribirBusqueda(valor: string): void {
    this.catalogo.busqueda.set(valor);
    this.cancelarEspera();
    // Espacios al inicio o al final no cambian la búsqueda: no se repite la petición.
    if (valor.trim() === this.ultimoTermino) {
      return;
    }
    this.temporizador = setTimeout(() => this.buscar(), ESPERA_BUSQUEDA_MS);
  }

  protected enviarBusqueda(evento: Event): void {
    evento.preventDefault();
    this.buscar();
  }

  protected limpiarBusqueda(): void {
    const habiaTermino = this.catalogo.busqueda().trim() !== '' || this.ultimoTermino !== '';
    this.catalogo.busqueda.set('');
    if (habiaTermino) {
      this.buscar();
    } else {
      this.cancelarEspera();
    }
    this.enfocarBusqueda();
  }

  protected alPresionarEscape(evento: Event): void {
    evento.preventDefault();
    this.limpiarBusqueda();
  }

  protected elegirCategoria(id: number | null): void {
    this.catalogo.categoriaId.set(this.catalogo.categoriaId() === id ? null : id);
    this.buscar();
  }

  protected elegirCategoriaDesdeSelect(valor: string): void {
    if (valor === '') {
      this.catalogo.categoriaId.set(null);
      this.buscar();
      return;
    }

    const id = Number(valor);
    this.catalogo.categoriaId.set(Number.isNaN(id) ? null : id);
    this.buscar();
  }

  protected alternarMasCategorias(): void {
    this.mostrarTodasCategorias.update((actual) => !actual);
  }

  protected elegirDisponibilidad(valor: string): void {
    const opcion = this.disponibilidades.find((d) => d.valor === valor);
    this.catalogo.disponibilidad.set(opcion?.valor ?? null);
    this.buscar();
  }

  protected elegirOrden(valor: string): void {
    this.catalogo.orden.set(valor as OrdenCatalogo);
    this.buscar();
  }

  protected alternarFiltrosMovil(): void {
    this.filtrosAbiertosMovil.update((v) => !v);
  }

  protected quitarFiltro(id: FiltroActivo['id']): void {
    if (id === 'categoria') {
      this.catalogo.categoriaId.set(null);
    } else if (id === 'disponibilidad') {
      this.catalogo.disponibilidad.set(null);
    } else {
      this.catalogo.orden.set('RELEVANCIA');
    }
    this.buscar();
  }

  protected limpiarFiltros(): void {
    this.reiniciarFiltros();
    this.buscar();
  }

  private reiniciarFiltros(): void {
    this.catalogo.busqueda.set('');
    this.catalogo.categoriaId.set(null);
    this.catalogo.disponibilidad.set(null);
    this.catalogo.orden.set('RELEVANCIA');
    this.catalogo.pagina.set(1);
  }

  protected irAPagina(pagina: number): void {
    this.catalogo.pagina.set(pagina);
    void this.catalogo.cargar();
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // jsdom no implementa scrollTo.
      }
    }
  }

  protected reintentar(): void {
    void this.catalogo.cargar();
  }

  protected abrirLibro(libro: LibroCatalogo): void {
    void this.router.navigate(['/catalogo', libro.id]);
  }

  private buscar(): void {
    this.cancelarEspera();
    const termino = this.catalogo.busqueda().trim();
    const cambioTermino = termino !== this.ultimoTermino;
    this.ultimoTermino = termino;
    this.catalogo.pagina.set(1);
    void this.catalogo.cargar();
    if (cambioTermino) {
      this.sincronizarUrl();
    }
  }

  /** Refleja el término en `?q=` sin crear entradas nuevas en el historial. */
  private sincronizarUrl(): void {
    void this.router.navigate([], {
      queryParams: { q: this.ultimoTermino || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private enfocarBusqueda(): void {
    this.campoBusqueda()?.nativeElement.focus();
  }

  private cancelarEspera(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }

  private async cargarRecomendaciones(): Promise<void> {
    const usuario = this.usuario();
    if (usuario?.rol !== 'LECTOR') {
      return;
    }
    try {
      this.recomendados.set(await this.catalogo.recomendacionesLector(usuario.id));
    } catch {
      this.recomendados.set([]);
    }
  }
}
