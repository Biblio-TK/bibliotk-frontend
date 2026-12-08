## Descripción

Describe brevemente los cambios introducidos en este Pull Request y el contexto funcional o técnico.

## Tipo de cambio

- [ ] `feat`: Nueva funcionalidad
- [ ] `fix`: Corrección de bug
- [ ] `refactor`: Refactorización sin cambios funcionales
- [ ] `style` / `chore` / `docs` / `test`: Mantenimiento, estilos o pruebas

## Checklist Frontend (Estándares de Producción)

- [ ] **Contrato OpenAPI actualizado**: Si hubo cambios en el backend, se regeneró el cliente con `npm run generate:api` y no se crearon servicios/interfaces HTTP manuales.
- [ ] **Sin errores de AOT/Template**: `npm run build -- --configuration production` y `npm run lint` compilan sin errores ni advertencias de plantillas estrictas (`strictTemplates`).
- [ ] **Arquitectura Angular moderno**: Se usaron Standalone Components, Control Flow (`@if`, `@for`, `@switch`, `@defer`), Signals (`signal`, `computed`, `input`, `output`), `ChangeDetectionStrategy.OnPush` e inyección con `inject()`.
- [ ] **Responsive verificado**: La interfaz fue verificada en resoluciones móvil, tablet y escritorio.
- [ ] **Tests pasando**: Todas las pruebas unitarias pasan exitosamente (`npx ng test --watch=false --browsers=ChromeHeadless`).

## Vinculación y revisión

- [ ] **Issue vinculado:** el PR cierra su issue con `Closes #N` (o `Closes Biblio-TK/<repo>#N`).
- [ ] **Rama actualizada:** se integró `origin/develop` (`git fetch && git rebase origin/develop`) y se resolvieron los conflictos sin descartar cambios ajenos.
- [ ] **CI en verde:** el check obligatorio del repositorio pasa.
- [ ] **Revisión:** se solicitó revisión a un code owner (PO o SM) y se respondieron y resolvieron todas las conversaciones.
- [ ] **Capturas:** si cambia la interfaz, se adjuntan capturas de escritorio y móvil (y modo oscuro si aplica).
