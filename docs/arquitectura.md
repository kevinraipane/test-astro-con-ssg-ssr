# Documentación de Arquitectura: Prototipo SSG + SSR con Astro, Minibackend `/api` y Supabase

Este documento describe la arquitectura del prototipo de práctica del **Taller de Cerámica**, pensado para experimentar y verificar en vivo cómo conviven **SSG (Static Site Generation)** y **SSR (Server-Side Rendering)** dentro de un mismo proyecto de **Astro**, usando **CSS puro**, un minibackend desacoplado en servidor (`src/api/`), estándares de seguridad **OWASP API Security Top 10**, **Supabase** como base de datos PostgreSQL y compatibilidad lista para **Cloudflare Workers**.

---

## 1. Cómo conviven SSG y SSR en Astro

En **Astro** con el adaptador `@astrojs/cloudflare` y salida estática por defecto (`output: 'static'`), cada página o componente decide si se compila una sola vez o si se ejecuta en el servidor en cada visita:

| Capa | Renderizado | Cuándo se ejecuta | Rol en el prototipo |
| :--- | :--- | :--- | :--- |
| **Landing `/`** (`src/pages/index.astro`) | **SSG** (por defecto) | Una sola vez en `npm run build` | Hero, información del taller, ubicación, contacto y marca de hora de build estático |
| **Grilla de Cursos** (`src/components/CursosDinamicos.astro`) | **SSR vía Server Island** (`server:defer`) | En el servidor en **cada visita** | Lee cursos activos (`CursoPublicoDTO`) vía `src/api/queries/cursos/` y muestra la hora exacta de respuesta SSR |
| **Panel `/admin`** (`src/pages/admin.astro`) | **SSR completo** (`prerender = false`) | En el servidor en **cada visita** | Interfaz protegida (`Cache-Control: no-store`) para crear, editar, pausar o eliminar cursos |
| **Middleware HTTP** (`src/middleware.ts`) | **SSR** | En cada respuesta dinámica | Inyecta cabeceras de seguridad (`CSP`, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store` en rutas sensibles) |
| **Endpoints Públicos** (`src/pages/api/cursos/*`) | **SSR / API** (`prerender = false`) | En el servidor en cada request HTTP | Solo lectura pública con clave `publishable` + RLS y `CursoPublicoDTO` |
| **Endpoints Auth y Admin** (`src/pages/api/auth/*`, `src/pages/api/admin/cursos/*`) | **SSR / API** (`prerender = false`) | En el servidor en cada request HTTP | Controladores finos con `requestGuard`, `requireAdminSession`, delegación a `src/api/services/` y `src/api/queries/` |
| **Minibackend** (`src/api/*`) | **Solo Servidor** | Importado únicamente desde rutas/componentes SSR | Clientes Supabase, DTOs separados por privilegio, validadores anti-Mass Assignment, servicios, queries con proyección explícita y seguridad |

> [!TIP]
> **Verificación visual de SSG vs. SSR en la Landing (`/`):**
> - **Badge SSG:** muestra la fecha y hora en la que se ejecutó `npm run build`. Al recargar con `F5`, **permanece congelada**.
> - **Badge SSR (dentro del Server Island):** muestra la fecha y hora en la que el servidor consultó Supabase. Al recargar con `F5`, **se actualiza en cada visita** junto con cualquier cambio hecho desde `/admin`.

---

## 2. Diagrama de Arquitectura y Flujo de Datos

```mermaid
flowchart LR
    U["Navegador (Visitante / Admin)"] --> MW["Astro Middleware (Security Headers + no-store)"]

    subgraph Frontend["Presentación (CSS puro, sin innerHTML)"]
        SSG["Landing Estática / (HTML pre-compilado)"]
        SI["Server Island: CursosDinamicos (server:defer)"]
        ADMIN["Panel /admin (prerender = false)"]
    end

    subgraph HTTP["Rutas HTTP de Astro (Controladores finos)"]
        PUB["src/pages/api/cursos/* (Solo GET público)"]
        AUTH["src/pages/api/auth/* (login / logout)"]
        ADM["src/pages/api/admin/cursos/* (CRUD admin)"]
    end

    subgraph Backend["Minibackend en Servidor (src/api/)"]
        SEC["security/ (crypto timing-safe, session revocable, requestGuard)"]
        SVC["services/ (auth.service)"]
        VAL["validators/ (allowlist, reglas de negocio, anti-inyección)"]
        DTO["dto/ (DTOs público/admin y mappers entrada/salida)"]
        QRY["queries/ (proyección explícita de columnas)"]
        CFG["config/ (env + clientes Supabase)"]
    end

    MW -->|"HTML cacheado"| SSG
    SSG -.->|"Sub-request automático"| SI
    MW -->|"Render bajo demanda"| ADMIN

    ADMIN -->|"fetch POST /api/auth/*"| AUTH
    ADMIN -->|"fetch GET/POST/PATCH/DELETE /api/admin/cursos/*"| ADM
    MW --> PUB
    PUB --> VAL
    PUB --> QRY
    AUTH --> SEC
    AUTH --> VAL
    AUTH --> SVC
    SVC --> SEC
    SVC --> QRY
    ADM --> SEC
    ADM --> VAL
    ADM --> QRY
    SI -->|"Lectura directa en servidor"| QRY
    QRY --> DTO
    QRY --> CFG
    CFG -->|"SQL/REST parametrizado vía SDK"| SB["Supabase (PostgreSQL + RLS)"]
```

### Flujo de una edición desde `/admin` hasta `/`

```mermaid
sequenceDiagram
    actor Admin as Admin (/admin)
    participant Route as src/pages/api/admin/cursos/[id].ts
    participant Guard as src/api/security/requestGuard.ts & session.ts
    participant Val as src/api/validators/curso.validator.ts
    participant Query as src/api/queries/cursos/updateCurso.query.ts
    participant DB as Supabase (public.cursos)
    actor User as Visitante (/)
    participant Island as CursosDinamicos (server:defer)
    participant PubQuery as src/api/queries/cursos/getCursos.query.ts

    Admin->>Route: PATCH /api/admin/cursos/:id (JSON <= 16KB + Cookie HttpOnly)
    Route->>Guard: Verifica Origin, Content-Type, tamaño y requireAdminSession (HMAC + exp + session_version)
    Route->>Val: Valida UUID, allowlist de campos y reglas de negocio
    alt Datos inválidos o campos extra
        Val-->>Route: ApiError 400 (error.fields)
        Route-->>Admin: 400 Bad Request (JSON uniforme)
    else Datos válidos
        Route->>Query: updateCurso(env, id, actualizarDto)
        Query->>DB: UPDATE public.cursos (via mapper entrada) RETURNING columnas explícitas
        DB-->>Query: CursoAdminRow (validada por CHECK + triggers)
        Query-->>Route: CursoAdminDTO
        Route-->>Admin: 200 OK + Cache-Control: no-store + { data: CursoAdminDTO }
    end

    User->>User: Recarga / (HTML estático SSG intacto)
    User->>Island: Astro solicita el fragmento SSR
    Island->>PubQuery: getCursosPublicos(env)
    PubQuery->>DB: SELECT columnas públicas FROM public.cursos (RLS activo=true, LIMIT 100)
    DB-->>PubQuery: CursoPublicoRow[]
    PubQuery-->>Island: CursoPublicoDTO[]
    Island-->>User: HTML con el nuevo precio/horario sin recompilar
```

---

## 3. Estructura de Carpetas del Proyecto

La capa de frontend y el minibackend conviven en el mismo repo de Astro, pero **estrictamente separados**:

```text
test-astro-con-ssg-ssr/
├── docs/                                         # Documentación del proyecto
│   ├── arquitectura.md                           # Este documento
│   ├── reglas-de-negocio-y-bd.md                 # Tabla cursos, SQL endurecido, RLS, DTOs y contratos HTTP
│   ├── autenticacion-admin.md                    # Tabla usuarios, auth.service, PBKDF2 timing-safe y sesión revocable
│   └── plan-implementacion.md                    # Plan por tasks atómicas (< 200 líneas) y TDD
├── scripts/
│   └── hash-password.mjs                         # Generador reproducible de hash/salt PBKDF2 para el seed admin
├── tests/
│   ├── curso.validator.test.ts                   # Tests unitarios de reglas de negocio y anti-Mass Assignment
│   └── crypto.test.ts                            # Tests unitarios de PBKDF2, HMAC, timing-safe y requestGuard
├── supabase/
│   └── schema.sql                                # Script SQL de referencia (cursos, usuarios, CHECKs, funciones, RLS, seed)
├── README.md                                     # Guía rápida para GitHub y ejecución local
├── astro.config.mjs                              # Astro 5 + @astrojs/cloudflare (checkOrigin activo por defecto)
├── wrangler.jsonc                                # Configuración de Cloudflare Workers (observabilidad + assets)
├── .env.example                                  # Plantilla de variables de entorno
└── src/
    ├── middleware.ts                             # Cabeceras de seguridad (CSP, nosniff, DENY, Referrer-Policy, no-store)
    ├── api/                                      # MINIBACKEND (vive 100% en el servidor)
    │   ├── config/
    │   │   ├── env.ts                            # Lectura segura de variables (local y Cloudflare runtime)
    │   │   └── supabase.ts                       # Clientes Supabase: lectura pública (RLS) y escritura admin
    │   ├── dto/
    │   │   ├── curso.dto.ts                      # Columnas explícitas, CursoPublicoDTO, CursoAdminDTO y mappers entrada/salida
    │   │   └── usuario.dto.ts                    # Columnas explícitas, UsuarioAuthRow (interno) y UsuarioSesionPublicaDTO
    │   ├── validators/
    │   │   ├── curso.validator.ts                # UUID, allowlist, anti-Prototype Pollution y reglas de negocio
    │   │   └── auth.validator.ts                 # Allowlist, charset de identificador y tope de longitud de password
    │   ├── services/
    │   │   └── auth.service.ts                   # Autenticación timing-safe, lockout por intentos y revocación de sesión
    │   ├── queries/                              # Separado por entidad y operación (siempre columnas explícitas)
    │   │   ├── auth/
    │   │   │   ├── getUsuarioByIdentificador.query.ts  # SELECT auth (solo consumido por auth.service)
    │   │   │   ├── getUsuarioSesionById.query.ts       # SELECT vigencia de sesión (sin hashes)
    │   │   │   └── updateEstadoLoginUsuario.query.ts   # UPDATE intentos/lockout o incremento de session_version
    │   │   └── cursos/
    │   │       ├── getCursos.query.ts            # SELECT público (CursoPublicoDTO) y admin (CursoAdminDTO) con LIMIT
    │   │       ├── getCursoById.query.ts         # SELECT individual por UUID (público o admin)
    │   │       ├── createCurso.query.ts          # INSERT vía mapper explícito de entrada
    │   │       ├── updateCurso.query.ts          # UPDATE parcial + mapeo seguro de errores Postgres
    │   │       └── deleteCurso.query.ts          # DELETE por UUID (retorna solo confirmación { id, eliminado })
    │   ├── security/
    │   │   ├── crypto.ts                         # PBKDF2-SHA256 (comparación constante + dummy) y HMAC-SHA256
    │   │   ├── requestGuard.ts                   # Validación Origin/Sec-Fetch-Site, Content-Type (415), límite body (413), 405
    │   │   └── session.ts                        # Cookie __Host-taller_session (SameSite=Strict) y requireAdminSession
    │   └── errors/
    │       └── apiError.ts                       # ApiError tipado, sanitización de errores Postgres y jsonOk/jsonError
    ├── styles/
    │   └── global.css                            # CSS puro (variables CSS, layout responsive, sin frameworks)
    ├── layouts/
    │   └── Layout.astro                          # Shell HTML común y navegación entre / y /admin
    ├── components/
    │   ├── CursosDinamicos.astro                 # Server Island SSR que consulta getCursosPublicos
    │   ├── AdminLoginForm.astro                  # Formulario de login SSR para /admin (consume /api/auth/login)
    │   └── AdminCursosPanel.astro                # Panel CRUD en /admin (consume /api/admin/cursos, sin innerHTML)
    └── pages/
        ├── index.astro                           # Landing SSG + <CursosDinamicos server:defer />
        ├── admin.astro                           # Panel SSR (prerender = false): login si no hay sesión, gestión si es admin
        └── api/                                  # Controladores HTTP finos de Astro (exponen rutas /api/*)
            ├── auth/
            │   ├── login.ts                      # POST /api/auth/login (delega a auth.service)
            │   └── logout.ts                     # POST /api/auth/logout (revoca session_version y limpia cookie)
            ├── cursos/                           # Namespace público (solo lectura, cliente publishable + RLS)
            │   ├── index.ts                      # GET /api/cursos
            │   └── [id].ts                       # GET /api/cursos/:id (404 uniforme si inactivo o inexistente)
            └── admin/
                └── cursos/                       # Namespace administrativo (requireAdminSession + no-store)
                    ├── index.ts                  # GET /api/admin/cursos | POST /api/admin/cursos
                    └── [id].ts                   # GET /api/admin/cursos/:id | PATCH | DELETE
```

### ¿Por qué separar `src/api/` de `src/pages/api/` y separar `/api/cursos` de `/api/admin/cursos`?
- En Astro, **todo archivo dentro de `src/pages/api/` se convierte automáticamente en un endpoint HTTP**.
- Por eso, `src/pages/api/*` contiene únicamente **controladores finos** (validación HTTP con `requestGuard`, verificación de sesión y respuesta JSON). Ningún controlador manipula filas crudas `*Row`, hashes criptográficos ni SQL.
- Separar `/api/cursos/*` (público, solo lectura con RLS) de `/api/admin/cursos/*` (administrativo, siempre protegido y sin caché) elimina el riesgo de **BFLA (OWASP API5)** y de *cache poisoning* en Cloudflare.
- **Regla de aislamiento:** ningún `<script>` de navegador importa archivos de `src/api/`. El navegador solo consume endpoints HTTP vía `fetch` y renderiza texto con `textContent` / APIs del DOM (prohibido `innerHTML` / `set:html`).

---

## 4. Manejo de Variables de Entorno, Cabeceras y Privacidad de Logs

Variables requeridas en `.env` (local, excluido de Git) y en Cloudflare Workers Secrets (producción):

```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable_o_anon_key>
SUPABASE_SERVICE_ROLE_KEY=<service_role_o_secret_key>
SESSION_SECRET=<secreto_aleatorio_min_32_caracteres>
```

- **Ninguna variable lleva el prefijo `PUBLIC_`**: todas se leen exclusivamente en el servidor mediante `src/api/config/env.ts` y jamás deben aparecer en `dist/client/`.
- **Lecturas públicas** (Server Island y `GET /api/cursos*`): usan exclusivamente la clave `publishable` respetando RLS (`activo = true`) y privilegios mínimos por columna.
- **Autenticación y operaciones admin** (`/api/auth/*` y `/api/admin/*`): las rutas protegidas validan cookie `HttpOnly` + `SameSite=Strict` + firma HMAC + `exp` + `session_version` vigente en BD y operan con `SUPABASE_SERVICE_ROLE_KEY` únicamente dentro del servidor. Ver [autenticacion-admin.md](./autenticacion-admin.md).
- **Cabeceras de seguridad (`src/middleware.ts`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy` restrictiva, política CORS **Same-Origin estricta** (sin `Access-Control-Allow-Origin: *`) y `Cache-Control: no-store` en `/admin`, `/api/auth/*` y `/api/admin/*`.
- **Redacción de logs y trazas (`wrangler.jsonc`):** con `observability` y `traces` habilitados en Cloudflare Workers, está prohibido loguear contraseñas, headers `Cookie`/`Authorization`, tokens de sesión, `UsuarioAuthRow` o secretos de entorno.

---

## 5. Nota Crítica: `npm run dev` vs `npm run build && npm run preview`

- En **`npm run dev`**, Astro ejecuta todas las páginas bajo demanda para agilizar el desarrollo, por lo que la hora de build SSG también se recalcula en cada recarga.
- Para comprobar el comportamiento real de **SSG congelado + SSR dinámico + seguridad de producción**, la prueba válida es siempre:
  ```powershell
  npm run build
  npm run preview
  ```
