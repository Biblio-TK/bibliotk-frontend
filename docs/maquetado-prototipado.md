# Maquetado, Prototipado y Gestión de Versiones — Biblio-TK

## Índice

1. [Maquetado y Prototipado](#maquetado-y-prototipado)
2. [Justificación de la Herramienta y Plataforma de Versionamiento](#justificación-de-la-herramienta-y-plataforma-de-versionamiento)
3. [Definición y Diseño del Flujo de Trabajo (Workflow)](#definición-y-diseño-del-flujo-de-trabajo-workflow)
4. [Configuración y Parámetros del Entorno de Versiones](#configuración-y-parámetros-del-entorno-de-versiones)
5. [Repositorio en Funcionamiento y Evidencias](#repositorio-en-funcionamiento-y-evidencias)
6. [Diagramas del Sistema (Arquitectura / Casos de Uso / DER)](#diagramas-del-sistema-arquitectura--casos-de-uso--der)

---

## 1. Maquetado y Prototipado

Enlace al diseño interactivo en Figma:
[Prototipo Interactivo Biblio-TK en Figma](https://www.figma.com/design/JPGkQqTHZraevU9aAg8lJ1/Sin-t%C3%ADtulo?node-id=0-1&p=f&t=akgN8GP6CiS3pPYb-0)

Se diseñó e implementó un prototipo interactivo de media/alta fidelidad en Figma estructurado en dos áreas operativas principales:

- **Portal de Autogestión (Lector):** Incluye las interfaces de emisión de credencial digital con código QR dinámico, explorador del catálogo público con filtros por facetas y disponibilidad en tiempo real, así como el panel de seguimiento de préstamos activos y fechas límites de devolución.
- **Portal Administrativo (Bibliotecario):** Contempla el módulo de mostrador para registro rápido de salidas mediante lectura de QR/ISBN, vista de devoluciones manuales con inspección física del ejemplar, módulo de caja para multas en efectivo y la consola de monitorización de la cola de sincronización offline.

---

## 2. Justificación de la Herramienta y Plataforma de Versionamiento

Para el control de versiones del proyecto Biblio-TK, se seleccionó **Git** como sistema de control de versiones distribuido y **GitHub** como plataforma de alojamiento remoto.

- **Justificación técnica de Git:** Al tratarse de un equipo multidisciplinario de cinco integrantes trabajando de manera paralela en áreas críticas (Frontend PWA en Angular 19, Backend en NestJS, diseño de esquemas en PostgreSQL con Drizzle ORM e infraestructura con Docker/Nginx), Git ofrece una arquitectura distribuida que previene cuellos de botella y pérdidas accidentales de código. Su sistema eficiente de ramificación (_branching_) y combinación (_merging_) permite aislar el desarrollo de características complejas —tales como la persistencia en IndexedDB o el motor de auditoría— sin comprometer la estabilidad del sistema base.
- **Justificación de GitHub:** Proporciona un ecosistema integral con control de acceso basado en roles, protección de ramas principales, integración continua con GitHub Actions, revisión de código por pares a través de Pull Requests y trazabilidad completa de incidencias y despliegues.

---

## 3. Definición y Diseño del Flujo de Trabajo (Workflow)

Se definió un flujo de trabajo basado en **GitHub Flow** con ramas de integración por características:

- **Ramas Principales:**
  - `main`: Código estable listo para despliegue en producción.
  - `develop`: Rama de integración continua donde convergen las características validadas del Sprint.
- **Ramas de Soporte y Trabajo:**
  - `feature/<nombre-funcionalidad>`: Ramas de corta duración creadas a partir de `develop` para el desarrollo de cada historia de usuario.
  - `fix/<nombre-bug>`: Correcciones puntuales sobre el código de integración.

---

## 4. Configuración y Parámetros del Entorno de Versiones

- **Políticas de Protección de Ramas:**
  - Requiere revisión y aprobación obligatoria de al menos un revisor por pares antes de combinar.
  - Verificación automática de linters (`eslint`), formateadores (`prettier`) y pruebas unitarias antes del merge.
- **Hooks Automatizados (Husky):**
  - `commit-msg`: Validación estricta con Commitlint bajo el estándar Conventional Commits.
  - `pre-commit`: Ejecución automatizada de lint-staged para asegurar calidad y formateo de código sin fricciones.

---

## 5. Repositorio en Funcionamiento y Evidencias

El proyecto se encuentra centralizado en el repositorio remoto oficial de la organización Biblio-TK:

- **Historial de confirmaciones estructurado bajo la convención de Conventional Commits (`feat`, `fix`, `docs`, `refactor`, `chore`), garantizando trazabilidad en cada incremento.**
- **Aplicación rigurosa de GitHub Flow mediante ramas `feature/` creadas a partir de `develop`/`main`, combinadas exclusivamente a través de Pull Requests aprobados tras revisión de código por pares.**
- **Evidencia de trabajo colaborativo y balanceado entre los cinco integrantes del equipo de desarrollo, cumpliendo con los objetivos y tareas asignadas durante los Sprints.**

---

## 6. Diagramas del Sistema (Arquitectura / Casos de Uso / DER)

- **Arquitectura de Software:** PWA Offline-First construida con Angular 19 (Standalone, OnPush, Signals), conectada mediante REST/JSON a NestJS y persistencia híbrida en PostgreSQL (Drizzle ORM) e IndexedDB local.
- **Casos de Uso Principales:** Autogestión de préstamos por lectores mediante credencial QR, circulación en mostrador por bibliotecarios, y sincronización resiliente de transacciones offline.
- **Diagrama Entidad-Relación (DER):** Modelado relacional que vincula usuarios, credenciales digitales, material bibliográfico, ejemplares físicos, préstamos, devoluciones, multas y bitácora de auditoría inmutable.
