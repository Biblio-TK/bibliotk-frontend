# Changelog

Todos los cambios relevantes de `bibliotk-frontend` se registran en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-08

Primera versión de producción del cliente web de Biblio-TK (Angular 21, PWA). Consume la API de `bibliotk-backend` `v1.0.0`.

### Added

- **Portal público:** landing, catálogo con filtros, ordenamiento y paginación, ficha de libro con ubicación topográfica, y formulario de inscripción con fotografía, aviso de privacidad y reCAPTCHA (#4, #14, #15, #16, #41, #45, #61, #105, #108).
- **Portal del lector:** préstamos y devoluciones, renovación con la regla de una renovación en los 3 días previos, credencial digital QR con PDF y quiosco de autopréstamo con solicitudes pendientes (#8, #32, #38, #110, #111).
- **Portal del bibliotecario:** mostrador de préstamos y devoluciones, alta de material por ISBN con escáner y cámara, inventario con buscador global y filtros, ubicaciones por ejemplar, padrón con dictamen y carnets, multas y notificaciones de circulación (#3, #5, #13, #34, #35, #36, #78, #79, #106, #113, #114, #115).
- **Portal del administrador:** gestión completa del personal, estado MFA y reinicio asistido, parámetros globales y bitácora de auditoría (#44, #76, #102, #124, #125).
- **Modo offline:** service worker, cola en IndexedDB y panel de sincronización por lote (#40, #43).
- **Autenticación y cuenta:** login con MFA (TOTP o código de respaldo), diálogo global de verificación _step-up_, recuperación de contraseña por correo, detección de sesión expirada con guards por rol, sesiones activas con cierre remoto y pregunta secreta para recuperar la contraseña sin correo (#74, #75, #126, #128, #138, #139).
- **Interfaz:** modo oscuro, menú móvil accesible, captura de foto con cámara web y cierre de modales con botón, clic fuera y `Esc` (#39, #63, #72, #73).
- **Calidad y entrega:** cobertura con `@vitest/coverage-v8` publicada como artefacto de CI, imagen en GHCR y despliegue automático en la VPS (#83, #85, #133).

### Fixed

- Modo offline del mostrador: consultas en caché y sincronización por lote tras recuperar la red (#62, #127).
- Portadas: subida multipart a MinIO en lugar de Base64 (error 413) y respaldo ante portadas externas rotas o de 1×1 en la vista previa del alta (#77, #134).
- Parámetros globales: validación de los topes de 31 días y $100 MXN en la edición _inline_ y contraste de los inputs en modo noche (#136, #137).
- Error `NG01352` al editar ejemplares, cámara que seguía encendida tras capturar la portada y bloqueo `MFA_NOT_CONFIGURED` guiado a la configuración de MFA (#65, #103, #104).
- Producción: `apiUrl` en `/api`, CSP compatible y `RECAPTCHA_SITE_KEY` inyectada en tiempo de ejecución (#81, #82).
- Tiempo de espera de Vitest ampliado para corridas con cobertura (#135).

[1.0.0]: https://github.com/Biblio-TK/bibliotk-frontend/releases/tag/v1.0.0
