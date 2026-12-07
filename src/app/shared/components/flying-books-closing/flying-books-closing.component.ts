import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-flying-books-closing',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      position: relative;
      width: 100%;
      overflow: hidden;
    }

    .books-flight-svg {
      width: 100%;
      height: auto;
      max-height: 250px;
      display: block;
      overflow: visible;
    }

    .air-trail {
      fill: none;
      stroke: var(--book-vec-trail);
      stroke-linecap: round;
    }

    .book-cover {
      fill: var(--book-vec-fill);
      stroke: var(--book-vec-stroke);
      stroke-linejoin: round;
      stroke-linecap: round;
    }

    .book-cover-accent {
      fill: var(--book-vec-accent);
      stroke: var(--book-vec-stroke);
      stroke-linejoin: round;
      stroke-linecap: round;
    }

    .book-page {
      fill: var(--book-vec-page);
      stroke: var(--book-vec-stroke);
      stroke-linejoin: round;
      stroke-linecap: round;
    }

    .book-line {
      fill: none;
      stroke: var(--book-vec-stroke);
      stroke-linecap: round;
    }

    .soar-1 {
      animation: book-soar 6.5s ease-in-out infinite;
    }
    .soar-2 {
      animation: book-soar 7.4s ease-in-out 1.1s infinite;
    }
    .soar-3 {
      animation: book-soar 5.8s ease-in-out 2.2s infinite;
    }
    .soar-4 {
      animation: book-soar 6.9s ease-in-out 0.6s infinite;
    }

    @keyframes book-soar {
      0%,
      100% {
        transform: translate(0px, 0px);
      }
      50% {
        transform: translate(5px, -7px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .soar-1,
      .soar-2,
      .soar-3,
      .soar-4 {
        animation: none;
      }
    }
  `,
  template: `
    <footer class="stage-90 pt-4 pb-10 select-none" aria-label="Cierre institucional Biblio-TK">
      <svg class="books-flight-svg" viewBox="0 0 1440 240" fill="none" aria-hidden="true">
        <!-- Estelas diagonales de viento (de abajo-izquierda hacia arriba-derecha) -->
        <path
          class="air-trail"
          stroke-width="1.3"
          stroke-dasharray="8 10"
          d="M 40 212 C 360 184, 760 124, 1390 34"
        />
        <path class="air-trail" stroke-width="1.1" d="M 110 226 C 450 194, 880 138, 1340 58" />
        <path
          class="air-trail"
          stroke-width="1"
          stroke-dasharray="4 9"
          d="M 20 186 C 340 156, 740 96, 1260 22"
        />

        <!-- Hoja suelta 1 (abajo izquierda) -->
        <g class="soar-3" transform="translate(95, 198) rotate(-22)">
          <path
            class="book-page"
            stroke-width="1.2"
            d="M -18 -6 Q 0 -14 20 -4 L 16 10 Q -2 2 -20 8 Z"
          />
          <line class="book-line" stroke-width="0.9" x1="-10" y1="-1" x2="8" y2="-2" />
        </g>

        <!-- Libro 1: Abierto despegando desde la izquierda -->
        <g class="soar-1">
          <g transform="translate(215, 182) rotate(-19) scale(1.08)">
            <!-- Cubierta inferior -->
            <path
              class="book-cover-accent"
              stroke-width="1.5"
              d="M 0 12 L -56 2 L -48 -14 L 0 -2 L 48 -14 L 56 2 Z"
            />
            <!-- Páginas abiertas como alas -->
            <path
              class="book-page"
              stroke-width="1.4"
              d="M 0 8 Q -26 -8 -52 -4 L -45 -20 Q -22 -22 0 -6 Q 22 -22 45 -20 L 52 -4 Q 26 -8 0 8 Z"
            />
            <!-- Hoja central levantándose -->
            <path class="book-page" stroke-width="1.2" d="M 0 -6 Q -18 -26 -38 -24 Q -16 -12 0 8" />
            <line class="book-line" stroke-width="1.4" x1="0" y1="-6" x2="0" y2="12" />
          </g>
        </g>

        <!-- Libro 2: Tomo cerrado inclinado ascendiendo -->
        <g class="soar-2">
          <g transform="translate(455, 152) rotate(-16) scale(0.96)">
            <polygon class="book-cover" stroke-width="1.5" points="-38,-8 26,-18 42,-4 -22,6" />
            <polygon class="book-page" stroke-width="1.3" points="-22,6 42,-4 40,6 -24,16" />
            <polygon
              class="book-cover-accent"
              stroke-width="1.5"
              points="-38,-8 -22,6 -24,16 -40,2"
            />
            <!-- Listón separador -->
            <path class="book-line" stroke-width="1.3" d="M -24 11 Q -36 22 -48 20" />
          </g>
        </g>

        <!-- Hoja suelta 2 (centro-izquierda) -->
        <g class="soar-4" transform="translate(590, 126) rotate(-14)">
          <path
            class="book-page"
            stroke-width="1.15"
            d="M -16 -5 Q 2 -13 18 -3 L 14 9 Q -2 1 -18 7 Z"
          />
        </g>

        <!-- Libro 3: Gran libro abierto en pleno vuelo (centro) -->
        <g class="soar-3">
          <g transform="translate(740, 114) rotate(-15) scale(1.18)">
            <path
              class="book-cover"
              stroke-width="1.5"
              d="M 0 13 L -58 4 L -50 -12 L 0 -1 L 50 -12 L 58 4 Z"
            />
            <path
              class="book-page"
              stroke-width="1.45"
              d="M 0 9 Q -28 -9 -54 -4 L -46 -21 Q -22 -24 0 -6 Q 22 -24 46 -21 L 54 -4 Q 28 -9 0 9 Z"
            />
            <path class="book-page" stroke-width="1.2" d="M 0 -6 Q 19 -28 40 -26 Q 18 -13 0 9" />
            <line class="book-line" stroke-width="1" x1="-36" y1="-11" x2="-14" y2="-6" />
            <line class="book-line" stroke-width="1" x1="14" y1="-6" x2="36" y2="-11" />
            <line class="book-line" stroke-width="1.4" x1="0" y1="-6" x2="0" y2="13" />
          </g>
        </g>

        <!-- Libro 4: Cuaderno / Ensayo planeando (centro-derecha) -->
        <g class="soar-1">
          <g transform="translate(1015, 78) rotate(-13) scale(0.95)">
            <path
              class="book-cover-accent"
              stroke-width="1.4"
              d="M 0 10 L -46 2 L -39 -12 L 0 -2 L 39 -12 L 46 2 Z"
            />
            <path
              class="book-page"
              stroke-width="1.35"
              d="M 0 6 Q -22 -8 -42 -4 L -36 -18 Q -18 -20 0 -5 Q 18 -20 36 -18 L 42 -4 Q 22 -8 0 6 Z"
            />
            <line class="book-line" stroke-width="1.3" x1="0" y1="-5" x2="0" y2="10" />
          </g>
        </g>

        <!-- Hoja suelta 3 (arriba-derecha) -->
        <g class="soar-2" transform="translate(1155, 56) rotate(-11) scale(0.9)">
          <path
            class="book-page"
            stroke-width="1.15"
            d="M -15 -5 Q 2 -12 17 -3 L 13 8 Q -2 1 -17 6 Z"
          />
        </g>

        <!-- Libro 5: Libro abierto alejándose arriba a la derecha -->
        <g class="soar-4">
          <g transform="translate(1285, 42) rotate(-11) scale(0.78)">
            <path
              class="book-cover"
              stroke-width="1.5"
              d="M 0 10 L -48 2 L -40 -12 L 0 -2 L 40 -12 L 48 2 Z"
            />
            <path
              class="book-page"
              stroke-width="1.4"
              d="M 0 6 Q -23 -8 -44 -4 L -38 -18 Q -18 -20 0 -5 Q 18 -20 38 -18 L 44 -4 Q 23 -8 0 6 Z"
            />
            <line class="book-line" stroke-width="1.3" x1="0" y1="-5" x2="0" y2="10" />
          </g>
        </g>
      </svg>

      <div
        class="mt-2 pt-4 border-t border-line flex flex-col md:flex-row items-center justify-between gap-3 text-center md:text-left text-[11px] font-mono text-ink-muted"
      >
        <span>© {{ currentYear }} Biblio-TK · Universidad Tecnológica</span>
        <div
          class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 uppercase tracking-wider"
        >
          <a routerLink="/" class="hover:text-ink transition-colors whitespace-nowrap">Inicio</a>
          <a routerLink="/catalogo" class="hover:text-ink transition-colors whitespace-nowrap"
            >Catálogo</a
          >
          <a routerLink="/login" class="hover:text-ink transition-colors whitespace-nowrap"
            >Acceso Estudiantil</a
          >
        </div>
        <span>Acervo Académico &amp; Repositorio Institucional</span>
      </div>
    </footer>
  `,
})
export class FlyingBooksClosingComponent {
  protected readonly currentYear = new Date().getFullYear();
}
