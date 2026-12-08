# Biblio-TK — Frontend (Angular PWA)

Aplicación web progresiva (_offline-first_) del **Sistema Integral de Gestión Bibliotecaria Biblio-TK**. Una sola SPA atiende tres portales según el rol del usuario:

| Portal   | Rol                      | Funciones principales                                                                                                                                  |
| :------- | :----------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Público  | Sin sesión               | Landing, catálogo con disponibilidad y ubicación, solicitud de acceso, login y recuperación de contraseña                                              |
| Lector   | `LECTOR`                 | Credencial digital QR, préstamos activos e historial, renovaciones, autopréstamo, multas                                                               |
| Personal | `BIBLIOTECARIO`, `ADMIN` | Mostrador de préstamos y devoluciones (con modo offline), catalogación por ISBN, inventario, usuarios, multas, configuración, personal y MFA, bitácora |

Repositorios relacionados: [`bibliotk-backend`](https://github.com/Biblio-TK/bibliotk-backend) (API NestJS) · [`bibliotk-infra`](https://github.com/Biblio-TK/bibliotk-infra) (Docker, Nginx, BD) · [`bibliotk-docs`](https://github.com/Biblio-TK/bibliotk-docs) (documentación por unidad).

---

## 1. Requisitos

- **Node.js 22** (versión fijada en `.nvmrc`; es la que usa CI). Con `nvm`: `nvm use`.
- npm 10 o superior.
- El backend corriendo en `http://localhost:3000` (ver `bibliotk-infra` → `make up-db` y `bibliotk-backend` → `npm run start:dev`).

> **Node 25 o superior:** Node trae su propio `localStorage`, que tapa el de `jsdom` y hace fallar las pruebas con _"localStorage is not defined"_. Usa Node 22 o ejecuta las pruebas con `NODE_OPTIONS=--no-webstorage` (en PowerShell: `$env:NODE_OPTIONS='--no-webstorage'`).

## 2. Instalación

```bash
npm ci
```

`npm ci` también instala los hooks de Git (Husky): `lint-staged` corre ESLint y Prettier en cada commit y Commitlint valida el mensaje.

## 3. Configuración (`src/environments/`)

| Archivo                      | Se usa en                    | `apiUrl`                | Notas                                                                                |
| :--------------------------- | :--------------------------- | :---------------------- | :----------------------------------------------------------------------------------- |
| `environment.development.ts` | `npm start`                  | `http://localhost:3000` | Clave de prueba pública de reCAPTCHA (siempre pasa)                                  |
| `environment.ts`             | `npm run build` (producción) | `/api`                  | Nginx enruta `/api/*` al backend; la _site key_ de reCAPTCHA se inyecta al desplegar |

El backend debe permitir el origen del frontend en `CORS_ORIGIN` (por defecto incluye `http://localhost:4200`). No se guardan secretos en este repositorio: todo lo que vive en `environment*.ts` es público.

## 4. Comandos

| Comando                | Qué hace                                                                             |
| :--------------------- | :----------------------------------------------------------------------------------- |
| `npm start`            | Servidor de desarrollo en `http://localhost:4200` con recarga automática             |
| `npm run build`        | Build de producción en `dist/bibliotk-frontend/browser/` (incluye el service worker) |
| `npm run lint`         | ESLint (Angular + TypeScript estricto, sin `any`)                                    |
| `npm test`             | Pruebas unitarias con Vitest en modo _watch_                                         |
| `npm run test:cov`     | Pruebas una sola vez con reporte de cobertura (ver §5)                               |
| `npm run generate:api` | Regenera el cliente HTTP tipado desde `openapi.json` (ver §6)                        |

## 5. Pruebas y cobertura

- **Runner:** `@angular/build:unit-test` con **Vitest 4** y entorno `jsdom` (`vitest.config.ts`); `fake-indexeddb` simula la cola offline.
- **Archivos de prueba:** `src/**/*.spec.ts`, junto al código que prueban.
- **Cobertura:** `npm run test:cov` usa `@vitest/coverage-v8` y genera:
  - resumen en consola (`text` y `text-summary`);
  - `coverage/bibliotk-frontend/index.html` (reporte navegable);
  - `coverage/bibliotk-frontend/coverage-summary.json`.

  Se excluyen el cliente autogenerado (`src/app/core/api/**`), los _fixtures_ de prueba y los propios `*.spec.ts` (configuración en `angular.json` → `test.options`).

- **CI:** cada push y PR a `develop` / `main` ejecuta lint, build de producción y `npm run test:cov`, y publica la carpeta `coverage/` como artefacto **`frontend-coverage`** del workflow _CI Angular_.

## 6. Contrato con el backend (OpenAPI)

El frontend **no** escribe servicios HTTP ni interfaces a mano: todo se consume desde `src/app/core/api`, generado con `ng-openapi-gen`.

1. En `bibliotk-backend`: `npm run openapi:generate` (actualiza su `openapi.json`).
2. Copia ese `openapi.json` a la raíz de este repositorio.
3. `npm run generate:api`
4. Formatea lo generado para no chocar con otros PRs: `npx prettier --write src/app/core/api`
5. Nunca edites a mano `src/app/core/api/**`.

## 7. Modo offline y service worker

El service worker (`ngsw-config.json`) **solo se registra en el build de producción**; con `npm start` no hay caché offline.

Para probarlo hace falta servir el build de producción detrás de Nginx (que enruta `/api`):

- **En producción:** [`https://biblio-tk.duckdns.org`](https://biblio-tk.duckdns.org).
- **En local:** en `bibliotk-infra`, copia `.env.prod.example` a `.env.prod`, ajusta los valores y ejecuta `make up-prod`, que levanta el stack de producción con `docker-compose.prod.yml`. El perfil de desarrollo (`make up-full`) usa `ng serve` y **no** registra el service worker.

Inicia sesión como bibliotecario y entra al mostrador. En DevTools → _Network_ marca _Offline_: los préstamos y devoluciones se guardan en `IndexedDB` (`offline-queue-db`), y al volver la red el panel de sincronización los envía a `POST /sync/batch`.

## 8. Estructura del código

```text
src/app/
├── core/
│   ├── api/          # Cliente HTTP autogenerado (no editar)
│   ├── auth/         # AuthService, guards (authGuard, roleGuard), interceptores JWT y MFA step-up
│   ├── services/     # Conectividad, cola offline (IndexedDB), sincronización, reCAPTCHA
│   └── theme/        # Modo claro / oscuro
├── features/         # Un directorio por módulo funcional, cargado con lazy loading
│   ├── admin/  auth/  autoprestamo/  bibliotecario/  catalogacion/  catalogo/
│   └── circulacion/  dashboard/  landing/  lector/  multas/  usuarios/
├── shared/           # Componentes, directivas, pipes y validadores reutilizables
├── app.routes.ts     # Rutas; las privadas usan authGuard + roleGuard(...roles)
└── app.config.ts     # Providers, interceptores y revalidación de sesión al iniciar
```

**Seguridad en el cliente:**

- La sesión solo es válida mientras el JWT no haya vencido; al expirar, o ante un `401`, se cierra y se redirige a `/login?sesion=expirada`.
- `roleGuard` toma el rol del token, no del `localStorage`.
- Ante `403 MFA_REQUIRED`, el interceptor de _step-up_ pide el código MFA y reintenta la petición.

La autorización real siempre la aplica el backend.

**Estándares obligatorios** (detalle en [`AGENTS.md`](./AGENTS.md)):

- _Standalone components_, _control flow_ (`@if`, `@for`), _signals_ y `ChangeDetectionStrategy.OnPush`.
- Inyección con `inject()`.
- Cero `any`.
- PrimeNG + Tailwind CSS.

## 9. Despliegue

- `Dockerfile` multi-etapa: compila con Node y sirve `dist/` con Nginx (`nginx.conf`).
- Al fusionar en `develop`, el workflow _CI Angular_ publica la imagen `ghcr.io/biblio-tk/bibliotk-frontend` en GHCR y despliega en el VPS de producción ([`https://biblio-tk.duckdns.org`](https://biblio-tk.duckdns.org)). El proceso de liberación y _rollback_ está en `bibliotk-docs/Unidad4/09-proceso-release.md`.

## 10. Flujo de contribución

1. Toma o crea un issue y asígnatelo.
2. Crea la rama desde `develop`: `git switch -c feat/<descripcion> origin/develop` (o `fix/`, `chore/`, `ci/`, `style/`, `docs/`).
3. Haz commits con _Conventional Commits_ (`feat(catalogo): ...`); Commitlint los valida.
4. Antes de abrir el PR: `npm run lint`, `npm run build` y `npm run test:cov`.
5. Abre el PR hacia `develop` con la plantilla completa y `Closes #N`.
6. El ruleset exige:
   - CI en verde;
   - la aprobación de un _code owner_: `@EGuereca` (Product Owner) o `@LGSUSDLR` (Scrum Master);
   - las conversaciones resueltas.

## Equipo

José Enrique Güereca Muñoz (_Product Owner_) · Jesús Manuel De La Rosa Guillén (_Scrum Master_) · David Jonatan Castañeda Valenzuela · Iker Jesús Flores Luna · Jesús Emilio Olvera Cortinas — Universidad Tecnológica de Torreón, Desarrollo Web Integral.
