# Reglas de Arquitectura y Estándares Frontend (AGENTS.md)

Este documento define las reglas obligatorias de arquitectura, desarrollo y calidad para todos los desarrolladores del equipo y asistentes de IA que trabajen en este repositorio (**BiblioTK Frontend - Angular**).

---

## 1. Standalone Components Exclusivos

- **Obligatorio**: Todos los componentes, directivas y pipes deben ser **Standalone** (`standalone: true` por defecto en Angular moderno).
- **Prohibido**: Está estrictamente prohibido crear nuevos `NgModule` (`@NgModule`). La configuración de rutas y proveedores debe realizarse mediante funciones standalone (`provideRouter`, `provideHttpClient`, etc.).

## 2. Nuevo Control Flow en Plantillas

- **Obligatorio**: Utilizar exclusivamente la sintaxis de bloques de control de flujo integrada en Angular:
  - `@if (...) { ... } @else { ... }`
  - `@for (item of items(); track item.id) { ... } @empty { ... }`
  - `@switch (value()) { @case (...) { ... } @default { ... } }`
  - `@defer (...) { ... } @placeholder { ... } @loading { ... } @error { ... }`
- **Prohibido**: No utilizar las directivas estructurales heredadas `*ngIf`, `*ngFor`, `*ngSwitch` ni importar `CommonModule` para ese propósito.

## 3. Gestión de Estado Reactivo con Angular Signals y OnPush

- **Obligatorio**: Priorizar **Angular Signals** para el estado local y reactivo en componentes y servicios:
  - Estado escribible: `signal()`
  - Estado derivado: `computed()`
  - Entradas y salidas de componentes: `input()`, `input.required()`, `output()`, `model()`
- **Obligatorio**: Todos los componentes deben declarar explícitamente `changeDetection: ChangeDetectionStrategy.OnPush` en su decorador `@Component`.

## 4. Inyección de Dependencias con `inject()`

- **Obligatorio**: Realizar toda inyección de dependencias utilizando la función `inject()` de `@angular/core` como propiedades de clase (`private readonly api = inject(...)`).
- **Prohibido**: No inyectar servicios ni tokens a través del `constructor(...)`.

## 5. Sincronización de API con OpenAPI (`ng-openapi-gen`)

- **Prohibido**: Está prohibido escribir interfaces (DTOs/modelos) o servicios HTTP (`HttpClient`) a mano para consumir endpoints del backend NestJS.
- **Obligatorio**: Todo consumo de endpoints y tipado del backend debe importarse desde `src/app/core/api`, el cual es autogenerado ejecutando:
  ```bash
  npm run generate:api
  ```
- No editar manualmente los archivos dentro de `src/app/core/api`, ya que son sobrescritos en cada regeneración del contrato OpenAPI.

## 6. Tipado Estricto y Prohibición de `any`

- **Prohibido**: Queda estrictamente prohibido el uso del tipo `any`.
- **Obligatorio**: Respetar las banderas estrictas del compilador (`strict: true`, `strictInjectionParameters: true`, `strictTemplates: true`). En caso de tipos dinámicos o desconocidos, utilizar `unknown` con _type guards_ o genéricos fuertemente tipados.
