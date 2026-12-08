# 📋 Especificación Técnica: Módulo de Alumnos y Carnets Digitales (Bibliotecario)

**Proyecto:** Biblio-TK — Sistema Integral de Gestión Bibliotecaria  
**Versión:** 1.2.0 (Diseño UI Oficial Basado en Mockup de Padrón y KPIs)  
**Dirigido a:** Equipo de Desarrollo / Asistente de Codificación (OpenCode)  
**Alcance:** Backend (NestJS + Drizzle ORM) y Frontend (Angular 21 + PrimeNG + Tailwind CSS)  
**Referencia Visual:** `mockup-padron-usuarios.jpg` (en la raíz del proyecto)

---

## 📑 Índice

1. [Objetivo y Contexto Operativo](#1-objetivo-y-contexto-operativo)
2. [Lineamientos Específicos del Módulo](#2-lineamientos-específicos-del-módulo)
3. [Especificación Visual de Interfaz (UI/UX Mockup)](#3-especificación-visual-de-interfaz-uiux-mockup)
   - [3.1 Encabezado y Acciones Globales](#31-encabezado-y-acciones-globales)
   - [3.2 Tablero de Métricas Rápidas (4 KPIs)](#32-tablero-de-métricas-rápidas-4-kpis)
   - [3.3 Barra de Búsqueda con Atajo](#33-barra-de-búsqueda-con-atajo)
   - [3.4 Tabla Principal del Padrón](#34-tabla-principal-del-padrón)
   - [3.5 Modal del Carnet Digital Oficial](#35-modal-del-carnet-digital-oficial)
4. [Modelo de Base de Datos y Entidades](#4-modelo-de-base-de-datos-y-entidades)
5. [Especificación del Backend (NestJS)](#5-especificación-del-backend-nestjs)
   - [5.1 Endpoints Existentes](#51-endpoints-existentes)
   - [5.2 Nuevos Endpoints a Implementar](#52-nuevos-endpoints-a-implementar)
   - [5.3 DTOs y Validaciones](#53-dtos-y-validaciones)
   - [5.4 Lógica de Negocio y Generación Criptográfica](#54-lógica-de-negocio-y-generación-criptográfica)
   - [5.5 Auditoría y Trazabilidad (logs_sistema)](#55-auditoría-y-trazabilidad-logs_sistema)
6. [Especificación del Frontend (Angular 21)](#6-especificación-del-frontend-angular-21)
7. [Contratos de Interfaz (JSON Payloads)](#7-contratos-de-interfaz-json-payloads)
8. [Plan de Tareas y Criterios de Aceptación (DoD)](#8-plan-de-tareas-y-criterios-de-aceptación-dod)

---

## 1. Objetivo y Contexto Operativo

Dotar al bibliotecario (`BIBLIOTECARIO`) y administrador (`ADMIN`) de un submódulo visual de alto impacto dentro del Portal Administrativo para:

1. **Administrar exclusivamente el Padrón de Alumnos (Lectores):** Dar de alta alumnos, consultar el censo escolar con filtros y búsqueda en tiempo real, visualizar solvencias/multas y dictaminar solicitudes pendientes.
2. **Emitir Carnets Digitales Oficiales con Código QR:** Cada alumno cuenta con un gafete virtual identificado con el logo oficial de **Biblio-TK** y un código QR criptográfico único que actúa como llave transaccional para préstamos en mostrador (RF-08).
3. **Exportación e Integridad:** Generación/descarga del carnet en formato **PDF** y capacidad de regenerar el código QR en caso de extravío.

---

## 2. Lineamientos Específicos del Módulo

> [!IMPORTANT]
> Reglas obligatorias para la implementación:
>
> 1. **Registro exclusivo de Alumnos:** En este módulo **NO** se registran ni seleccionan roles de administradores ni bibliotecarios; el formulario de alta y edición fija automáticamente el rol en `'LECTOR'`.
> 2. **Identidad Visual del Carnet (Logo Biblio-TK):** El carnet digital **NO** lleva el logo de la UTT. Debe utilizar el **logo oficial de Biblio-TK** (guardado en `/logo-bibliotk.png`).
> 3. **Exportación en PDF Únicamente:** Se elimina la impresión directa a papel. La única acción de exportación física del carnet es **"Imprimir PDF" / "Descargar PDF"**.
> 4. **Privacidad del Carnet (Sin Rol ni Token Visible):**
>    - **NO** debe verse la etiqueta ni texto del rol (ej. no debe decir `"Rol: Lector"`).
>    - **NO** debe mostrarse la cadena en texto plano del token hash. El token vive codificado exclusivamente dentro de la matriz del código QR.
> 5. **Fidelidad Visual al Mockup:** La vista del padrón debe coincidir con la disposición, tarjetas KPI, barra de búsqueda y tabla ilustradas en `mockup-padron-usuarios.jpg`.

---

## 3. Especificación Visual de Interfaz (UI/UX Mockup)

La interfaz se estructura siguiendo estrictamente la referencia visual `mockup-padron-usuarios.jpg`:

```
+---------------------------------------------------------------------------------------------------------+
| MÓDULO DE USUARIOS Y CARNETS > PADRÓN GENERAL                                                           |
| Padrón y Gestión de Usuarios                                   [📥 Exportar Padrón]  [👤+ + Nuevo Usuario F4] |
| Administración del registro de estudiantes, estados de solvencia y emisión de credenciales digitales.    |
+---------------------------------------------------------------------------------------------------------+
|                                                                                                         |
|  +--------------------+   +--------------------+   +--------------------+   +--------------------+      |
|  | TOTAL DE USUARIOS  |   | USUARIOS SOLVENTES |   | CON MORA O MULTA   |   | CREDENCIALES QR    |      |
|  | 1,420           👥 |   | 1,385           🛡️ |   | 28              ⚠️ |   | 1,310           🪪 |      |
|  | +3.2%    MATRÍCULA |   | 97.5%          SIN |   | $420.00 MXN        |   | 92.2%          110 |      |
|  | ciclo         2026 |   | Solvencia SANCIONES|   | pendiente BLOQUEADO|   | llave dig. PENDIENT|      |
|  +--------------------+   +--------------------+   +--------------------+   +--------------------+      |
|                                                                                                         |
|  +---------------------------------------------------------------------------------------------------+  |
|  | 🔍  Buscar por nombre, matrícula o correo institucional...                                    [Q] |  |
|  +---------------------------------------------------------------------------------------------------+  |
|                                                                                                         |
|  MATRÍCULA / ID    ALUMNO / TITULAR                  PROGRAMA Y FACULTAD         ESTADO DE CUENTA       |
|  -----------------------------------------------------------------------------------------------------  |
|  | 2021-0492       [Foto🟢] Alejandro Morales Méndez   Ing. en Tecnologías Inf.    ● Activo / Solvente    |
|  |                          alejandro@utt.edu.mx      Facultad de Tecnología                            |
|  |                                                                                                      |
|  | 2019-3321       [DR🔴]   David Ruiz Peralta         Ing. Mecatrónica            ● Con Mora Activa      |
|  |                          david.ruiz@utt.edu.mx     Facultad de Ingeniería                            |
|  |                                                                                                      |
|  | 2018-0955       [CM🔴]   Carlos Mendoza Soto        Ing. en Procesos Ind.       ● Suspendido           |
|  |                          carlos.m@utt.edu.mx       Facultad de Producción                            |
|  -----------------------------------------------------------------------------------------------------  |
|  Mostrando 1 a 5 de 1,420 registros registrados                       [Anterior] [1] [2] [3] ... [Siguiente]
+---------------------------------------------------------------------------------------------------------+
```

### 3.1 Encabezado y Acciones Globales

- **Breadcrumb superior:** Texto en tamaño pequeño (`text-xs font-semibold tracking-wider text-indigo-600 uppercase`):  
  `MÓDULO DE USUARIOS Y CARNETS > PADRÓN GENERAL`
- **Título Principal:** `Padrón y Gestión de Usuarios` (`text-3xl font-bold text-slate-900 tracking-tight`).
- **Subtítulo:** `Administración del registro de estudiantes, estados de solvencia y emisión de credenciales digitales.` (`text-sm text-slate-500`).
- **Botones Superiores (Acciones):**
  - **Exportar Padrón:** Botón secundario outline (`bg-white border border-slate-300 text-slate-700 hover:bg-slate-50`), icono `pi pi-download`.
  - **+ Nuevo Usuario (F4):** Botón primario en tono morado/azul índigo (`bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-sm`), icono `pi pi-user-plus` y atajo de teclado accesible con la tecla <kbd>F4</kbd>.

---

### 3.2 Tablero de Métricas Rápidas (4 KPIs)

Un grid de 4 tarjetas (`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6`):

1. **Card 1: TOTAL DE USUARIOS**
   - Encabezado: `TOTAL DE USUARIOS` en mayúsculas pequeñas gris + Icono de grupo de usuarios con fondo azul suave.
   - Cifra principal: `1,420` (`text-3xl font-extrabold text-slate-900`).
   - Footer de tarjeta: Badge `+3.2% este ciclo` en azul claro + etiqueta `MATRÍCULA 2026`.
2. **Card 2: USUARIOS SOLVENTES**
   - Encabezado: `USUARIOS SOLVENTES` + Icono de escudo/check verde.
   - Cifra principal: `1,385`.
   - Footer de tarjeta: Badge con punto verde `● 97.5% Solvencia` + etiqueta `SIN SANCIONES`.
3. **Card 3: CON MORA O MULTA**
   - Encabezado: `CON MORA O MULTA` + Icono triangular de alerta rojo.
   - Cifra principal: `28`.
   - Footer de tarjeta: Badge con fondo rojizo pastel `$420.00 MXN pendiente` + etiqueta en mayúsculas rojas `BLOQUEADOS`.
4. **Card 4: CREDENCIALES QR**
   - Encabezado: `CREDENCIALES QR` + Icono de gafete/código QR morado.
   - Cifra principal: `1,310`.
   - Footer de tarjeta: Badge `● 92.2% con llave digital` + etiqueta `110 PENDIENTES`.

---

### 3.3 Barra de Búsqueda con Atajo

- Componente input estilizado con bordes redondeados (`rounded-xl bg-white border border-slate-200 shadow-xs px-4 py-3 flex items-center`).
- Icono de búsqueda a la izquierda (`pi pi-search text-slate-400`).
- Placeholder: `"Buscar por nombre, matrícula o correo institucional..."`.
- Badge lateral a la derecha: <kbd class="px-2 py-0.5 text-xs bg-slate-100 border border-slate-300 rounded text-slate-500 font-mono">Q</kbd> (atajo para auto-enfocar el buscador al teclear `Q`).

---

### 3.4 Tabla Principal del Padrón

- **Encabezado con fondo azulado muy sutil (`bg-slate-50/80` o `bg-blue-50/30`):**
  - `MATRÍCULA / ID`
  - `ALUMNO / TITULAR`
  - `PROGRAMA Y FACULTAD`
  - `ESTADO DE CUENTA`
- **Estilo de cada Fila:**
  - **Barra lateral de acento:** Cada fila incluye en su extremo izquierdo una pequeña barra vertical:
    - Color **Azul índigo** si la cuenta está activa y solvente.
    - Color **Rojo carmesí** si el alumno tiene mora activa o está suspendido.
  - **Columna Matrícula:** Tipografía monoespaciada con peso intermedio (`font-mono font-bold text-slate-800`), ej. `2021-0492`.
  - **Columna Alumno / Titular:**
    - Avatar circular: Fotografía del alumno o círculo con iniciales estilizado (ej. `DR`, `CM`).
    - Punto indicador de presencia: Punto verde pequeño en la esquina inferior derecha si solvente, o rojo si tiene adeudo.
    - Nombre completo en negrita (`text-sm font-semibold text-slate-900`).
    - Correo electrónico institucional debajo en gris (`text-xs text-slate-500`).
  - **Columna Programa y Facultad:**
    - Nombre de carrera en texto regular (`text-sm text-slate-800`), ej. `Ingeniería en Tecnologías de la Información`.
    - Subtexto de facultad/división (`text-xs text-slate-400`), ej. `División de Tecnologías`.
  - **Columna Estado de Cuenta (Badges):**
    - **Activo / Solvente:** Pill con fondo verde claro y punto verde brillante: `● Activo / Solvente`.
    - **Con Mora Activa:** Pill con fondo rosa/rojo pastel y punto rojo: `● Con Mora Activa`.
    - **Suspendido:** Pill con fondo morado/gris y punto rojo: `● Suspendido`.
  - **Interacción:** Al hacer clic en cualquier alumno de la tabla, se abre el modal del **Carnet Digital**.
- **Paginación del Footer:**
  - Texto a la izquierda: `Mostrando 1 a 10 de 1,420 registros registrados`.
  - Botones numerados a la derecha con el número activo en fondo azul índigo (`bg-indigo-600 text-white rounded-lg`).

---

### 3.5 Modal del Carnet Digital Oficial

Al seleccionar un alumno o pulsar el botón de carnet, se abre el modal con diseño de credencial institucional:

```
+-------------------------------------------------------------+
|  [📘 LOGO BIBLIO-TK]        BIBLIO-TK                       |
|  CENTRO DE INFORMACIÓN Y SERVICIOS BIBLIOTECARIOS            |
+-------------------------------------------------------------+
|                                                             |
|   +---------------+      ALUMNO: ALEJANDRO MORALES MÉNDEZ   |
|   |               |      MATRÍCULA: 2021-0492               |
|   |   FOTOGRAFÍA  |      CARRERA: ING. TECNOLOGÍAS INF.     |
|   |   DEL ALUMNO  |      VIGENCIA: 31 / DIC / 2026          |
|   |               |                                         |
|   +---------------+                                         |
|                                                             |
|   --------------------------------------------------------  |
|                                                             |
|            +-----------------------+                        |
|            |      [ CÓDIGO QR ]    |                        |
|            |    (Escaneo Óptico)   |                        |
|            +-----------------------+                        |
|                                                             |
|         * Escanea este código en el mostrador para préstamos *
+-------------------------------------------------------------+
|   [ 📄 Imprimir PDF ]           [ 🔄 Regenerar QR ]         |
+-------------------------------------------------------------+
```

- **Logo:** Se utiliza `/logo-bibliotk.png` (libro azul 3D con listón amarillo).
- **Datos del Alumno:** Nombre completo, matrícula, carrera y vigencia.
- **Sin Rol visible ni token hash en texto.**
- **Código QR centrado:** Módulo escaneable generado a partir de `credencialQr.qrTokenHash`.
- **Botones del Modal:**
  - **📄 Imprimir PDF:** Genera y descarga el PDF del carnet centrado en hoja estándar listo para impresión.
  - **🔄 Regenerar QR:** Botón secundario con diálogo de confirmación para revocar el QR anterior y generar uno nuevo.

---

## 4. Modelo de Base de Datos y Entidades

Esquema PostgreSQL en `src/database/schema/usuarios.schema.ts` (Drizzle ORM):

### Tabla `usuarios`

- `id`: UUID (PK).
- `matricula_o_identificador`: VARCHAR(50), NOT NULL, UNIQUE.
- `nombre`: VARCHAR(100), NOT NULL.
- `apellidos`: VARCHAR(100), NOT NULL.
- `email`: VARCHAR(150), NOT NULL, UNIQUE.
- `password_hash`: TEXT, NOT NULL (bcrypt).
- `telefono`: VARCHAR(20), NULL.
- `fotografia_url`: TEXT, NULL.
- `carrera_o_area`: VARCHAR(120), NULL.
- `rol`: ENUM `rol_usuario`, NOT NULL, DEFAULT `'LECTOR'`.
- `estado`: ENUM `estado_cuenta` (`'ACTIVO'`, `'PENDIENTE'`, `'SUSPENDIDO'`, `'RECHAZADO'`, `'INACTIVO'`).
- `limite_libros`: INT, DEFAULT 3.
- `dias_prestamo`: INT, DEFAULT 14.
- `aprobado_por_id`: UUID, FK -> usuarios.id.
- `fecha_aprobacion`: TIMESTAMPTZ, NULL.
- `motivo_rechazo_o_suspension`: TEXT, NULL.

### Tabla `credenciales_qr` (1:1 con `usuarios`)

- `id`: UUID (PK).
- `usuario_id`: UUID (FK UNIQUE -> usuarios.id).
- `qr_token_hash`: TEXT, NOT NULL, UNIQUE (`randomBytes(32).toString('hex')`).
- `esta_activa`: BOOLEAN, NOT NULL, DEFAULT TRUE.
- `fecha_emision`: TIMESTAMPTZ, NOT NULL, DEFAULT NOW().
- `fecha_expiracion`: TIMESTAMPTZ, NULL.

---

## 5. Especificación del Backend (NestJS)

### 5.1 Endpoints Existentes

- `POST /usuarios/solicitud`: Solicitud pública de inscripción (inicia en `PENDIENTE`).
- `GET /usuarios`: Listado paginado con filtros (`page`, `limit`, `estado`, `rol = LECTOR`, `search`).
- `PATCH /usuarios/:id/dictaminar`: Dictamen administrativo (`ACTIVO`, `RECHAZADO`, `SUSPENDIDO`). Si se aprueba, emite automáticamente la `credenciales_qr`.
- `GET /usuarios/:id/credencial`: Devuelve los datos del alumno y el objeto de credencial QR activa.
- `GET /usuarios/qr/:token`: Valida un código QR escaneado en mostrador o quiosco.

### 5.2 Nuevos Endpoints a Implementar en `UsuariosController`

#### 1. Métricas KPI del Padrón

- **Ruta:** `GET /usuarios/kpis`
- **Seguridad:** `@UseGuards(JwtAuthGuard, RolesGuard)` (`'ADMIN'`, `'BIBLIOTECARIO'`).
- **Respuesta:**
  ```json
  {
    "totalUsuarios": 1420,
    "usuariosSolventes": 1385,
    "porcentajeSolvencia": 97.5,
    "conMora": 28,
    "montoMoraTotal": 420.0,
    "credencialesEmitidas": 1310,
    "credencialesPendientes": 110
  }
  ```

#### 2. Alta Directa de Alumno por el Bibliotecario

- **Ruta:** `POST /usuarios`
- **Seguridad:** `@UseGuards(JwtAuthGuard, RolesGuard)` (`'ADMIN'`, `'BIBLIOTECARIO'`).
- **Regla:** Backend fija `rol: 'LECTOR'`. Se crea en estado `ACTIVO` y emite su `credenciales_qr` en la misma transacción Drizzle.
- **Body:** `CrearAlumnoAdminDto`

#### 3. Actualizar Datos de Alumno

- **Ruta:** `PUT /usuarios/:id` o `PATCH /usuarios/:id`
- **Seguridad:** `@UseGuards(JwtAuthGuard, RolesGuard)` (`'ADMIN'`, `'BIBLIOTECARIO'`).
- **Body:** `ActualizarAlumnoDto` (sin opción de alterar rol).

#### 4. Regenerar Código QR del Carnet

- **Ruta:** `POST /usuarios/:id/credencial/regenerar`
- **Seguridad:** `@UseGuards(JwtAuthGuard, RolesGuard)` (`'ADMIN'`, `'BIBLIOTECARIO'`).
- **Lógica:** Genera un nuevo token seguro de 64 caracteres hex, reemplaza el `qrTokenHash` y actualiza la fecha de emisión.

#### 5. Baja Lógica

- **Ruta:** `DELETE /usuarios/:id`
- **Efecto:** Cambia a `INACTIVO` y deshabilita la credencial QR.

---

### 5.3 DTOs y Validaciones

Crear en `src/modules/usuarios/dto/`:

#### `crear-alumno-admin.dto.ts`

```typescript
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, Length, Min } from 'class-validator';

export class CrearAlumnoAdminDto {
  @ApiProperty({ example: '2021-0492', description: 'Matrícula escolar única' })
  @IsString()
  @IsNotEmpty()
  @Length(3, 50)
  matriculaOIdentificador: string;

  @ApiProperty({ example: 'Alejandro' })
  @IsString()
  @IsNotEmpty()
  @Length(2, 100)
  nombre: string;

  @ApiProperty({ example: 'Morales Méndez' })
  @IsString()
  @IsNotEmpty()
  @Length(2, 100)
  apellidos: string;

  @ApiProperty({ example: 'alejandro.morales@universidad.edu.mx' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ example: 'AlumnoPass2026!' })
  @IsOptional()
  @IsString()
  @Length(6, 100)
  password?: string; // Si se omite, se usa la matrícula como contraseña por defecto

  @ApiPropertyOptional({ example: '8712345678' })
  @IsOptional()
  @IsString()
  telefono?: string;

  @ApiPropertyOptional({ example: 'https://cdn.bibliotk.com/fotos/20210492.jpg' })
  @IsOptional()
  @IsString()
  fotografiaUrl?: string;

  @ApiPropertyOptional({ example: 'Ingeniería en Tecnologías de la Información' })
  @IsOptional()
  @IsString()
  carreraOArea?: string;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @IsInt()
  @Min(0)
  limiteLibros?: number;

  @ApiPropertyOptional({ default: 14 })
  @IsOptional()
  @IsInt()
  @Min(1)
  diasPrestamo?: number;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsOptional()
  fechaExpiracionCredencial?: string;
}
```

#### `actualizar-alumno.dto.ts`

```typescript
import { PartialType } from '@nestjs/swagger';
import { CrearAlumnoAdminDto } from './crear-alumno-admin.dto';

export class ActualizarAlumnoDto extends PartialType(CrearAlumnoAdminDto) {}
```

---

### 5.4 Lógica de Negocio y Generación Criptográfica

- Token del QR: `randomBytes(32).toString('hex')`.
- Rol asignado en base de datos: Siempre `'LECTOR'`.
- Contraseña encriptada con `bcrypt` (10 rondas de salt).
- Validación de unicidad de matrícula y correo previa a la inserción.

### 5.5 Auditoría y Trazabilidad (`logs_sistema`)

Registrar eventos inmutables en `logs_sistema`:

- `'ALTA_ALUMNO'`
- `'DICTAMEN_APROBADO'` / `'DICTAMEN_RECHAZADO'`
- `'REGENERAR_QR'`
- `'ACTUALIZAR_ALUMNO'`

---

## 6. Especificación del Frontend (Angular 21)

### 6.1 Integración y Menú Lateral

- Añadir sección `'ALUMNOS'` a `bibliotecario-dashboard.component.ts`.
- Botón en sidebar de `bibliotecario-dashboard.component.html`:
  - Icono: `pi pi-id-card`
  - Texto: **"Padrón y Carnets"**

### 6.2 Atajos de Teclado

- <kbd>F4</kbd>: Abre inmediatamente el modal de **+ Nuevo Alumno**.
- <kbd>Q</kbd>: Enfoca automáticamente la barra de búsqueda general del padrón.

### 6.3 Servicio de Carnet PDF (`carnet-pdf.service.ts`)

- Utilizar una solución de exportación a PDF (como `jspdf` o `html2canvas` / render en backend) para generar un documento PDF de alta resolución ($300\text{ DPI}$) con las dimensiones de tarjeta credencial ($85.6\text{ mm} \times 53.98\text{ mm}$), incluyendo el logo de Biblio-TK, la fotografía, datos y el código QR generado.

---

## 7. Contratos de Interfaz (JSON Payloads)

### A. Alta de Alumno (`POST /usuarios`)

```json
{
  "matriculaOIdentificador": "2021-0492",
  "nombre": "Alejandro",
  "apellidos": "Morales Méndez",
  "email": "alejandro.morales@universidad.edu.mx",
  "password": "PasswordSeguro2026!",
  "telefono": "8712345678",
  "fotografiaUrl": "https://cdn.bibliotk.com/fotos/20210492.jpg",
  "carreraOArea": "Ingeniería en Tecnologías de la Información",
  "limiteLibros": 3,
  "diasPrestamo": 14,
  "fechaExpiracionCredencial": "2026-12-31T23:59:59.000Z"
}
```

### B. Respuesta de Expediente y Carnet (`GET /usuarios/:id/credencial`)

```json
{
  "usuario": {
    "id": "7a3b4c5d-6e7f-8a9b-0c1d-2e3f4a5b6c7d",
    "matriculaOIdentificador": "2021-0492",
    "nombre": "Alejandro",
    "apellidos": "Morales Méndez",
    "email": "alejandro.morales@universidad.edu.mx",
    "telefono": "8712345678",
    "fotografiaUrl": "https://cdn.bibliotk.com/fotos/20210492.jpg",
    "carreraOArea": "Ingeniería en Tecnologías de la Información",
    "rol": "LECTOR",
    "estado": "ACTIVO",
    "limiteLibros": 3,
    "diasPrestamo": 14,
    "aprobadoPorId": "11111111-2222-3333-4444-555555555555",
    "fechaAprobacion": "2026-11-08T18:00:00.000Z"
  },
  "credencialQr": {
    "id": "99998888-7777-6666-5555-444433332222",
    "usuarioId": "7a3b4c5d-6e7f-8a9b-0c1d-2e3f4a5b6c7d",
    "qrTokenHash": "9f83ab4e61203487cdef589123456789abcdef0123456789abcdef0123456789",
    "estaActiva": true,
    "fechaEmision": "2026-11-08T18:00:00.000Z",
    "fechaExpiracion": "2026-12-31T23:59:59.000Z"
  }
}
```

---

## 8. Plan de Tareas y Criterios de Aceptación (DoD)

### Fase 1: Backend

- [ ] Endpoint `GET /usuarios/kpis` para alimentar las 4 tarjetas superiores.
- [ ] Endpoint `POST /usuarios` asignando de forma inmutable `rol: 'LECTOR'` y emitiendo `credenciales_qr`.
- [ ] Endpoint `POST /usuarios/:id/credencial/regenerar` para reemplazar el `qrTokenHash`.
- [ ] Endpoint `PATCH /usuarios/:id` para actualizar datos del alumno sin permitir cambiar rol.
- [ ] Registro de auditoría en `logs_sistema`.

### Fase 2: Frontend

- [ ] Maquetar la cabecera con breadcrumbs, botón `[Exportar Padrón]` y botón `[+ Nuevo Usuario F4]`.
- [ ] Construir las 4 tarjetas KPI superiores con sus contadores y etiquetas informativas.
- [ ] Implementar la barra de búsqueda central con atajo de teclado <kbd>Q</kbd>.
- [ ] Diseñar la tabla del padrón idéntica al mockup: barras laterales de acento azul/rojo, avatares con punto de presencia y badges de estado (`Activo / Solvente`, `Con Mora Activa`, `Suspendido`).
- [ ] Construir el modal del **Carnet Digital** con el logo oficial `/logo-bibliotk.png`, código QR centrado y sin rol ni token visible.
- [ ] Implementar el servicio de exportación **Imprimir PDF** para descargar la credencial.
- [ ] Conectar el botón **Regenerar QR** con confirmación y refresco inmediato.

---

_Especificación oficial aprobada y lista para desarrollo por OpenCode._
