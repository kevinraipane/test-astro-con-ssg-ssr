# Documentación de Arquitectura: Prototipo SSG + SSR con Astro, Minibackend `/api` y Supabase

Este documento describe la arquitectura del prototipo de práctica del **Taller de Cerámica**, pensado para experimentar y verificar en vivo cómo conviven **SSG (Static Site Generation)** y **SSR (Server-Side Rendering)** dentro de un mismo proyecto de **Astro**, usando **CSS puro**, un minibackend desacoplado en servidor (`src/api/`), **Supabase** como base de datos PostgreSQL y compatibilidad lista para **Cloudflare Workers**.

---

## 1. Cómo conviven SSG y SSR en Astro

En **Astro** con el adaptador `@astrojs/cloudflare` y salida estática por defecto (`output: 'static'`), cada página o componente decide si se compila una sola vez o si se ejecuta en el servidor en cada visita:

| Capa | Renderizado | Cuándo se ejecuta | Rol en el prototipo |
| :--- | :--- | :--- | :--- |
| **Landing `/`** (`src/pages/index.astro`) | **SSG** (por defecto) | Una sola vez en `npm run build` | Hero, información del taller, ubicación, contacto y marca de hora de build estático |
| **Grilla de Cursos** (`src/components/CursosDinamicos.astro`) | **SSR vía Server Island** (`server:defer`) | En el servidor en **cada visita** | Lee cursos activos desde Supabase y muestra la marca de hora exacta de respuesta SSR |
| **Panel `/admin`** (`src/pages/admin.astro`) | **SSR completo** (`prerender = false`) | En el servidor en **cada visita** | Interfaz para crear, editar precios/días/horarios, pausar o eliminar cursos |
| **Endpoints HTTP** (`src/pages/api/cursos/*`) | **SSR / API** (`prerender = false`) | En el servidor en cada request HTTP | Controladores finos que reciben HTTP y delegan al minibackend `src/api/` |
| **Minibackend** (`src/api/*`) | **Solo Servidor** | Importado únicamente desde rutas/componentes SSR | Clientes Supabase, DTOs, validaciones de negocio, queries separadas por operación y seguridad |

> [!TIP]
> **Verificación visual de SSG vs. SSR en la Landing (`/`):**
> - **Badge SSG:** muestra la fecha y hora en la que se ejecutó `npm run build`. Al recargar con `F5`, **permanece congelada**.
> - **Badge SSR (dentro del Server Island):** muestra la fecha y hora en la que el servidor consultó Supabase. Al recargar con `F5`, **se actualiza en cada visita** junto con cualquier cambio hecho desde `/admin`.

---

## 2. Diagrama de Arquitectura y Flujo de Datos

```mermaid
flowchart LR
    U["Navegador (Visitante / Admin)"] --> CF["Astro (Local Preview / Cloudflare Worker)"]

    subgraph Frontend["Presentación (CSS puro)"]
        SSG["Landing Estática / (HTML pre-compilado)"]
        SI["Server Island: CursosDinamicos (server:defer)"]
        ADMIN["Panel /admin (prerender = false)"]
    end

    subgraph HTTP["Rutas HTTP de Astro"]
        ROUTES["src/pages/api/cursos/* (Controladores finos)"]
    end

    subgraph Backend["Minibackend en Servidor (src/api/)"]
        SEC["security/ (crypto PBKDF2/HMAC + session HttpOnly)"]
        VAL["validators/ (reglas de negocio y auth)"]
        DTO["dto/ (tipos y mappers)"]
        QRY["queries/ (cursos/* y auth/*)"]
        CFG["config/ (env + clientes Supabase)"]
    end

    CF -->|"HTML cacheado"| SSG
    SSG -.->|"Sub-request automático"| SI
    CF -->|"Render bajo demanda"| ADMIN

    ADMIN -->|"fetch GET/POST/PATCH/DELETE"| ROUTES
    ROUTES --> SEC
    ROUTES --> VAL
    ROUTES --> QRY
    SI -->|"Lectura directa en servidor"| QRY
    QRY --> DTO
    QRY --> CFG
    CFG -->|"SQL/REST vía SDK"| SB["Supabase (PostgreSQL + RLS)"]
```

### Flujo de una edición desde `/admin` hasta `/`

```mermaid
sequenceDiagram
    actor Admin as Admin (/admin)
    participant Route as src/pages/api/cursos/[id].ts
    participant Val as src/api/validators/curso.validator.ts
    participant Query as src/api/queries/cursos/updateCurso.query.ts
    participant DB as Supabase (public.cursos)
    actor User as Visitante (/)
    participant Island as CursosDinamicos (server:defer)

    Admin->>Route: PATCH /api/cursos/:id (JSON + cookie HttpOnly taller_session)
    Route->>Route: Valida sesión admin (src/api/security/session.ts)
    Route->>Val: Valida reglas de negocio sobre ActualizarCursoDTO
    alt Datos inválidos (ej. horario o precio irreal)
        Val-->>Route: Errores por campo
        Route-->>Admin: 400 Bad Request (JSON con detalle)
    else Datos válidos
        Route->>Query: updateCurso(id, dto)
        Query->>DB: UPDATE public.cursos ... RETURNING *
        DB-->>Query: Fila actualizada (validada también por CHECK en Postgres)
        Query-->>Route: CursoDTO
        Route-->>Admin: 200 OK (CursoDTO)
    end

    User->>User: Recarga / (HTML estático SSG intacto)
    User->>Island: Astro solicita el fragmento SSR
    Island->>DB: getCursos({ soloActivos: true })
    DB-->>Island: Cursos actualizados
    Island-->>User: HTML con el nuevo precio/horario sin recompilar
```

---

## 3. Estructura de Carpetas del Proyecto

La capa de frontend y el minibackend conviven en el mismo repo de Astro, pero **estrictamente separados**:

```text
test-astro-con-ssg-ssr/
├── docs/                                    # Documentación del proyecto
│   ├── arquitectura.md                      # Este documento
│   ├── reglas-de-negocio-y-bd.md            # Tabla cursos, SQL, RLS, DTOs y validaciones
│   ├── autenticacion-admin.md               # Tabla usuarios, PBKDF2 y login SSR con cookie HttpOnly
│   └── plan-implementacion.md               # Plan por tasks atómicas (< 200 líneas) y pruebas
├── scripts/
│   └── hash-password.mjs                    # Generador reproducible de hash/salt PBKDF2 para el seed admin
├── tests/
│   ├── curso.validator.test.ts              # Tests unitarios de reglas de negocio (node:test)
│   └── crypto.test.ts                       # Tests unitarios de PBKDF2 y HMAC (node:test)
├── supabase/
│   └── schema.sql                           # Script SQL de referencia (cursos, usuarios, CHECKs, trigger, RLS, seed)
├── README.md                                # Guía rápida para GitHub y ejecución local
├── astro.config.mjs                         # Astro + @astrojs/cloudflare
├── wrangler.jsonc                           # Configuración de Cloudflare Workers (observabilidad + assets)
├── .env.example                             # Plantilla de variables de entorno
└── src/
    ├── api/                                 # MINIBACKEND (vive 100% en el servidor)
    │   ├── config/
    │   │   ├── env.ts                       # Lectura segura de variables (local y Cloudflare runtime)
    │   │   └── supabase.ts                  # Clientes Supabase: lectura pública y escritura administrativa
    │   ├── dto/
    │   │   ├── curso.dto.ts                 # DTOs de cursos (CursoDTO, CrearCursoDTO, ActualizarCursoDTO) y mappers
    │   │   └── usuario.dto.ts               # DTOs de usuario/sesión (sin exponer hash ni salt)
    │   ├── validators/
    │   │   ├── curso.validator.ts           # Reglas de negocio (días válidos, horarios, duración, precio, cupo)
    │   │   └── auth.validator.ts            # Validación de credenciales de login
    │   ├── queries/                         # Separado por entidad y tipo de consulta
    │   │   ├── auth/
    │   │   │   └── getUsuarioByIdentificador.query.ts # SELECT usuario por identificador (cliente admin)
    │   │   └── cursos/
    │   │       ├── getCursos.query.ts       # SELECT lista (solo activos o todos)
    │   │       ├── getCursoById.query.ts    # SELECT individual por UUID
    │   │       ├── createCurso.query.ts     # INSERT curso nuevo
    │   │       ├── updateCurso.query.ts     # UPDATE parcial de curso
    │   │       └── deleteCurso.query.ts     # DELETE curso por UUID
    │   ├── security/
    │   │   ├── crypto.ts                    # PBKDF2-SHA256 + HMAC-SHA256 vía Web Crypto API (crypto.subtle)
    │   │   └── session.ts                   # Cookie HttpOnly taller_session y verificación de rol admin
    │   └── errors/
    │       └── apiError.ts                  # ApiError tipado y helpers de respuesta JSON uniforme
    ├── styles/
    │   └── global.css                       # CSS puro (variables CSS, layout responsive, sin frameworks)
    ├── layouts/
    │   └── Layout.astro                     # Shell HTML común y navegación entre / y /admin
    ├── components/
    │   ├── CursosDinamicos.astro            # Server Island SSR que consulta src/api/queries/cursos/getCursos.query.ts
    │   ├── AdminLoginForm.astro             # Formulario de login SSR para /admin
    │   └── AdminCursosPanel.astro           # Panel CRUD de cursos en /admin (consume /api/cursos)
    └── pages/
        ├── index.astro                      # Landing SSG + <CursosDinamicos server:defer />
        ├── admin.astro                      # Panel SSR (prerender = false): login si no hay sesión, gestión si es admin
        └── api/                             # Controladores HTTP de Astro (exponen rutas /api/*)
            ├── auth/
            │   ├── login.ts                 # POST /api/auth/login (valida contra public.usuarios y emite cookie HttpOnly)
            │   └── logout.ts                # POST /api/auth/logout (invalida cookie HttpOnly)
            └── cursos/
                ├── index.ts                 # GET /api/cursos | POST /api/cursos
                └── [id].ts                  # GET /api/cursos/:id | PATCH /api/cursos/:id | DELETE /api/cursos/:id
```

### ¿Por qué separar `src/api/` de `src/pages/api/`?
- En Astro, **todo archivo dentro de `src/pages/api/` se convierte automáticamente en un endpoint HTTP público**.
- Por eso, `src/pages/api/cursos/*` contiene únicamente **controladores finos** (parseo HTTP, verificación de método/headers y respuesta JSON).
- Toda la lógica real del minibackend —DTOs, mappers, reglas de negocio, consultas separadas por tipo, manejo de errores y conexión a Supabase— vive organizada en **`src/api/`**.
- **Regla de aislamiento:** ningún `<script>` de navegador importa archivos de `src/api/`. El navegador solo habla con los endpoints `/api/cursos/*` vía `fetch`.

---

## 4. Manejo de Variables de Entorno y Seguridad

Variables requeridas en `.env` (local, excluido de Git) y en Cloudflare Workers Secrets (producción):

```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable_o_anon_key>
SUPABASE_SERVICE_ROLE_KEY=<service_role_o_secret_key>
SESSION_SECRET=<secreto_aleatorio_min_32_caracteres>
```

- **Ninguna variable lleva el prefijo `PUBLIC_`**: todas se leen exclusivamente en el servidor mediante `src/api/config/env.ts`.
- **Lecturas públicas** (Server Island y `GET /api/cursos`): usan la clave pública/publishable respetando RLS (`activo = true`).
- **Autenticación y escrituras** (`POST /api/auth/login`, `GET /api/cursos?todos=1`, `POST`, `PATCH`, `DELETE`): las rutas protegidas validan la cookie `HttpOnly` firmada (`taller_session`, verificada con `SESSION_SECRET` y `rol === 'admin'`) y utilizan el cliente administrativo (`SUPABASE_SERVICE_ROLE_KEY`) exclusivamente dentro del servidor. Ver detalle completo en [autenticacion-admin.md](./autenticacion-admin.md).

---

## 5. Nota Crítica: `npm run dev` vs `npm run build && npm run preview`

- En **`npm run dev`**, Astro ejecuta todas las páginas bajo demanda para agilizar el desarrollo, por lo que la hora de build SSG también se recalcula en cada recarga.
- Para comprobar el comportamiento real de **SSG congelado + SSR dinámico**, la prueba válida es siempre:
  ```powershell
  npm run build
  npm run preview
  ```
