# Plan de Implementación por Tasks Atómicas (< 200 líneas por commit/PR)

## Resumen de Decisiones Confirmadas

- **Raíz del proyecto:** directorio raíz del repositorio (`.`)
- **Repositorio GitHub:** https://github.com/kevinraipane/test-astro-con-ssg-ssr
- **Documentación:** carpeta `/docs` (`arquitectura.md`, `reglas-de-negocio-y-bd.md`, `autenticacion-admin.md`, `plan-implementacion.md`) + `README.md` orientado a GitHub
- **Estilos:** **CSS puro** (sin Tailwind ni librerías CSS externas) y renderizado cliente seguro (prohibido `innerHTML` con datos de API)
- **Base de datos:** proyecto nuevo en **Supabase** vía MCP (organización: `<tu-organizacion>`, nombre: `taller-ceramica-ssg-ssr`, región: `sa-east-1`)
- **Alcance de datos:** tabla **`public.cursos`** (reglas realistas en doble capa incluyendo función `dias_sin_duplicados`, horario sin segundos y privilegios mínimos por columna) + tabla **`public.usuarios`** (1 usuario `admin` con clave robusta, `session_version`, `intentos_fallidos`, `bloqueado_hasta` y RLS cerrado)
- **Autenticación y seguridad OWASP API:** `src/api/services/auth.service.ts` (PBKDF2 timing-safe + hash *dummy* + lockout), cookie `__Host-taller_session` (`HttpOnly`, `SameSite=Strict`, revocable vía `session_version`), `requestGuard.ts` (CSRF `Origin`, `415`, `413`, `405`) y `src/middleware.ts` (cabeceras de seguridad + `Cache-Control: no-store`)
- **Namespaces HTTP separados:** `/api/cursos/*` (solo lectura pública + `CursoPublicoDTO`), `/api/admin/cursos/*` (CRUD admin + `CursoAdminDTO`) y `/api/auth/*` (login/logout)
- **Política de commits/PRs:** cada task apunta a **≤ 200 líneas de código escrito a mano** (excluyendo lockfiles autogenerados) y deja el proyecto compilando antes de pasar a la siguiente.
- **Reglas siempre activas:** `.agents/rules/arquitectura-minibackend.md` y `.agents/rules/seguridad-api-owasp.md` aplican automáticamente en todas las tasks.

---

## Estado del Plan (`Done` / `To Do`)

### Done
- [x] **T01** — Inicializar proyecto Astro + adaptador Cloudflare
- [x] **T02** — Proyecto en Supabase, esquema SQL endurecido y seed
- [x] **T03** — Infraestructura del minibackend (`config/`, `errors/`) y middleware de seguridad
- [x] **T04** — DTOs público/admin y mappers de entrada/salida de cursos
- [x] **T05** — Validadores de reglas de negocio de cursos y anti-Mass Assignment (TDD)
- [x] **T06** — Queries de lectura de cursos con proyección explícita
- [x] **T07** — Queries de escritura de cursos con mappers de entrada
- [x] **T08** — Crypto timing-safe PBKDF2/HMAC y `requestGuard` (TDD)
- [x] **T09** — DTOs, validador y queries de usuario
- [x] **T10** — Servicio `auth.service` y sesión `HttpOnly` revocable
- [x] **T11** — Endpoints HTTP `/api/auth/login` y `/api/auth/logout`
- [x] **T12** — Controladores HTTP de `/api/cursos` (público) y `/api/admin/cursos` (admin)
- [x] **T13** — Layout base y CSS puro
- [x] **T14** — Landing SSG (`/`) y Server Island SSR
- [x] **T15** — Gate de login SSR en `/admin`
- [x] **T16** — Panel CRUD de cursos en `/admin` (anti-XSS)
- [x] **T17** — `README.md` y verificación final de producción y seguridad

### To Do
*(Todas las tasks del plan han sido completadas)*

---

## Mapa de Tasks (17 commits pequeños)

| # | Commit sugerido | Archivos principales | Est. líneas | Skills / MCP / TDD | Verificación |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **T01** | `chore: inicializar proyecto Astro con adaptador Cloudflare` | `package.json`, `astro.config.mjs`, `wrangler.jsonc`, `tsconfig.json`, `.env.example`, `src/env.d.ts` | ~90* | `Context7` (Astro 5), `frameworks-on-cloudflare`, `workers.md` | `npm run build` *(Completada)* |
| **T02** | `feat(db): proyecto Supabase, esquema SQL endurecido, RLS y seed` | `supabase/schema.sql`, `scripts/hash-password.mjs` + setup en Supabase | ~175 | `Supabase MCP` (`create_project`, `execute_sql`, `get_advisors`), `supabase`, `supabase-postgres-best-practices` | `get_advisors` + query seed |
| **T03** | `feat(api): config env, Supabase, ApiError sanitizado y middleware` | `src/api/config/env.ts`, `supabase.ts`, `src/api/errors/apiError.ts`, `src/middleware.ts` | ~170 | `Context7` (`@supabase/supabase-js`, Astro middleware), `nuevo-endpoint-api` | `npx astro check` |
| **T04** | `feat(api): DTOs público/admin y mappers de entrada/salida de cursos` | `src/api/dto/curso.dto.ts`, script `test` en `package.json` | ~115 | `nuevo-endpoint-api`, `auditar-seguridad-api` | `npx astro check` |
| **T05** | `feat(api): validadores de cursos y anti-Mass Assignment (TDD)` | `tests/curso.validator.test.ts`, `src/api/validators/curso.validator.ts` | ~195 | **TDD (`node:test`)**, `nuevo-endpoint-api`, `auditar-seguridad-api` | `npm test` (Red → Green) |
| **T06** | `feat(api): queries de lectura de cursos con proyección explícita` | `src/api/queries/cursos/getCursos.query.ts`, `getCursoById.query.ts` | ~105 | `nuevo-endpoint-api`, `supabase` | `npx astro check` |
| **T07** | `feat(api): queries de escritura de cursos con mappers de entrada` | `src/api/queries/cursos/createCurso.query.ts`, `updateCurso.query.ts`, `deleteCurso.query.ts` | ~155 | `nuevo-endpoint-api`, `supabase` | `npx astro check` |
| **T08** | `feat(auth): crypto timing-safe PBKDF2/HMAC y requestGuard (TDD)` | `tests/crypto.test.ts`, `src/api/security/crypto.ts`, `src/api/security/requestGuard.ts` | ~185 | **TDD (`node:test`)**, `workers-best-practices`, `auditar-seguridad-api` | `npm test` (Red → Green) |
| **T09** | `feat(auth): DTOs, validador y queries de usuario` | `usuario.dto.ts`, `auth.validator.ts`, `getUsuarioByIdentificador.query.ts`, `getUsuarioSesionById.query.ts`, `updateEstadoLoginUsuario.query.ts` | ~160 | `nuevo-endpoint-api`, `auditar-seguridad-api` | `npx astro check` |
| **T10** | `feat(auth): servicio auth.service y sesión HttpOnly revocable` | `src/api/services/auth.service.ts`, `src/api/security/session.ts` | ~145 | `workers-best-practices`, `auditar-seguridad-api` | `npx astro check` |
| **T11** | `feat(auth): endpoints HTTP /api/auth/login y /api/auth/logout` | `src/pages/api/auth/login.ts`, `src/pages/api/auth/logout.ts` | ~80 | `nuevo-endpoint-api`, `Context7` (Astro endpoints/cookies) | `POST /api/auth/login` (`401`/`200` + revocación) |
| **T12** | `feat(api): endpoints HTTP /api/cursos y /api/admin/cursos` | `src/pages/api/cursos/index.ts`, `[id].ts`, `src/pages/api/admin/cursos/index.ts`, `[id].ts` | ~165 | `nuevo-endpoint-api`, `auditar-seguridad-api`, `Context7` | `GET 200`, `401/403/404/405/413/415` |
| **T13** | `feat(ui): layout base y estilos en CSS puro` | `src/styles/global.css`, `src/layouts/Layout.astro` | ~195 | `modern-web-guidance` | `npm run build` |
| **T14** | `feat(ui): landing SSG (/) y Server Island SSR de cursos` | `src/components/CursosDinamicos.astro`, `src/pages/index.astro` | ~175 | `Context7` (Server Islands), `modern-web-guidance`, `verificar-ssg-ssr`, `Chrome DevTools` | `build + preview`: SSG fijo vs SSR vivo |
| **T15** | `feat(ui): login SSR en /admin y vista protegida base` | `src/components/AdminLoginForm.astro`, `src/pages/admin.astro` | ~150 | `modern-web-guidance`, `Chrome DevTools` | Login/Logout SSR + `no-store` |
| **T16** | `feat(ui): panel CRUD de cursos en /admin (sin innerHTML)` | `src/components/AdminCursosPanel.astro` + integración en `admin.astro` | ~190 | `modern-web-guidance`, `Chrome DevTools`, `auditar-seguridad-api` | Ciclo completo `/admin` → `/` |
| **T17** | `docs: README para GitHub y auditoría final SSG + SSR + OWASP` | `README.md` | ~120 | `verificar-ssg-ssr`, `auditar-seguridad-api`, `Chrome DevTools`, `Supabase MCP` (`get_advisors`) | Runbooks + `npm test` + `get_advisors` |

*\*En T01 no se contabiliza `package-lock.json` al ser autogenerado por npm.*

---

## Detalle de cada Task

### T01 — Inicializar proyecto Astro + adaptador Cloudflare *(Completada)*
- **Herramientas:** `Context7` (Astro 5 + `@astrojs/cloudflare`), `frameworks-on-cloudflare`, regla `workers.md`.
- **Archivos:** `package.json`, `tsconfig.json`, `astro.config.mjs`, `wrangler.jsonc`, `.env.example`, `src/env.d.ts`.
- **Objetivo:** Astro 5 + TypeScript estricto + `@astrojs/cloudflare` + `@supabase/supabase-js` en `output: 'static'` (`security.checkOrigin` activo por defecto) y `wrangler.jsonc` con observabilidad habilitada.

### T02 — Proyecto en Supabase, esquema SQL endurecido y seed
> [!IMPORTANT]
> **Confirmación previa para Supabase MCP:**
> - **Organización:** `<tu-organizacion>`
> - **Nombre:** `taller-ceramica-ssg-ssr`
> - **Región:** `sa-east-1` (São Paulo)

- **Herramientas:** `Supabase MCP` (`create_project`, `get_project`, `execute_sql`, `get_advisors`, `get_project_url`, `get_publishable_keys`), skills `supabase` y `supabase-postgres-best-practices`.
- **Archivos:** `supabase/schema.sql`, `scripts/hash-password.mjs` (genera salt + hash PBKDF2 con política de contraseña robusta ≥ 14 chars).
- **Acciones:** crear proyecto vía MCP, esperar `ACTIVE_HEALTHY`, aplicar funciones endurecidas (`actualizar_timestamp()`, `dias_sin_duplicados()` con `revoke execute from public, anon, authenticated`), tablas `public.cursos` (con `CHECK` anti-duplicados, sin segundos y `GRANT SELECT` por columna) y `public.usuarios` (`session_version`, `intentos_fallidos`, `bloqueado_hasta`, RLS cerrado y `revoke all from public, anon, authenticated`), seed idempotente (3 cursos + 1 `admin`), y configurar `.env` local.
- **Criterio de cierre:** `get_advisors` (seguridad y rendimiento) limpio y verificación de `CHECK` (incluyendo rechazo real de `['Martes', 'Martes']` en Postgres).

### T03 — Infraestructura del minibackend (`config/`, `errors/`) y middleware de seguridad
- **Herramientas:** `Context7` (`@supabase/supabase-js` y Astro middleware), skill `nuevo-endpoint-api`.
- **Archivos:** `src/api/config/env.ts`, `src/api/config/supabase.ts`, `src/api/errors/apiError.ts`, `src/middleware.ts`.
- **Objetivo:** lectura centralizada de variables (`.env` y `locals.runtime.env`), clientes Supabase (público vs. admin), `ApiError` con sanitización de códigos Postgres (`23514` → `400`, `23505` → `409`, `22P02` → `400`, sin filtrar mensajes SQL) y middleware que emite `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `CSP` y `Cache-Control: no-store` en `/admin`, `/api/auth/*` y `/api/admin/*`.
- **Criterio de cierre:** `npx astro check` sin errores.

### T04 — DTOs público/admin y mappers de entrada/salida de cursos
- **Herramientas:** skills `nuevo-endpoint-api` y `auditar-seguridad-api`.
- **Archivos:** `src/api/dto/curso.dto.ts`, script `"test"` en `package.json`.
- **Objetivo:** definir `CURSO_PUBLICO_COLUMNS`, `CURSO_ADMIN_COLUMNS`, `CursoPublicoRow`, `CursoAdminRow`, `CursoPublicoDTO`, `CursoAdminDTO`, `CrearCursoDTO`, `ActualizarCursoDTO`, mappers de salida (`mapRowToCursoPublicoDTO`, `mapRowToCursoAdminDTO`) y mappers de entrada (`mapCrearCursoDtoToInsert`, `mapActualizarCursoDtoToUpdate`).
- **Criterio de cierre:** `npx astro check` sin errores.

### T05 — Validadores de reglas de negocio de cursos y anti-Mass Assignment (TDD)
- **Herramientas:** **TDD estricto (`node:test`)**, skills `nuevo-endpoint-api` y `auditar-seguridad-api`.
- **Archivos:** `tests/curso.validator.test.ts` (primero), `src/api/validators/curso.validator.ts` (después).
- **Objetivo:** escribir primero tests de casos válidos e inválidos (UUID, rechazo de claves desconocidas y `__proto__`/`constructor`/`prototype`, caracteres de control, nombre, descripción, días sin duplicados ni `null`, rango horario `08:00`–`22:00` sin segundos, duración `60`–`240` min, precio entero `5000`–`500000`, cupo `1`–`30` y actualización parcial), verificar Red e implementar hasta Green.
- **Criterio de cierre:** `npm test` al 100 % y `npx astro check` sin errores.

### T06 — Queries de lectura de cursos con proyección explícita
- **Herramientas:** skills `nuevo-endpoint-api` y `supabase`.
- **Archivos:** `src/api/queries/cursos/getCursos.query.ts`, `src/api/queries/cursos/getCursoById.query.ts`.
- **Objetivo:** separar lectura pública (`getCursosPublicos` / `getCursoPublicoById` con cliente `publishable`, RLS, `CURSO_PUBLICO_COLUMNS`, `LIMIT 100` y `CursoPublicoDTO`, devolviendo `404` uniforme si el curso está inactivo o no existe) de lectura administrativa (`getCursosAdmin` / `getCursoAdminById` con `CURSO_ADMIN_COLUMNS` y `CursoAdminDTO`).
- **Criterio de cierre:** `npx astro check` sin errores.

### T07 — Queries de escritura de cursos con mappers de entrada
- **Herramientas:** skills `nuevo-endpoint-api` y `supabase`.
- **Archivos:** `src/api/queries/cursos/createCurso.query.ts`, `src/api/queries/cursos/updateCurso.query.ts`, `src/api/queries/cursos/deleteCurso.query.ts`.
- **Objetivo:** implementar `INSERT`, `UPDATE` parcial (revalidando coherencia de horarios con estado actual y mapeando `23514` concurrente a `400`) y `DELETE` (devolviendo `{ id, eliminado: true }`) usando únicamente mappers de entrada, proyección explícita `CURSO_ADMIN_COLUMNS` y cliente administrativo.
- **Criterio de cierre:** `npx astro check` sin errores.

### T08 — Crypto timing-safe PBKDF2/HMAC y `requestGuard` (TDD)
- **Herramientas:** **TDD estricto (`node:test`)**, skills `workers-best-practices` y `auditar-seguridad-api`.
- **Archivos:** `tests/crypto.test.ts` (primero), `src/api/security/crypto.ts`, `src/api/security/requestGuard.ts`.
- **Objetivo:** tests + implementación de PBKDF2-SHA256 con comparación byte a byte en tiempo constante, `runDummyPasswordCheck`, tokens HMAC-SHA256 `v1` verificando `exp`/`iat`/`ver` con `crypto.subtle.verify()`, y `requestGuard` (verificación `Origin`/`Sec-Fetch-Site`, `Content-Type: application/json` → `415`, límite de tamaño → `413` y `405`).
- **Criterio de cierre:** `npm test` al 100 % y `npx astro check` sin errores.

### T09 — DTOs, validador y queries de usuario
- **Herramientas:** skills `nuevo-endpoint-api` y `auditar-seguridad-api`.
- **Archivos:** `src/api/dto/usuario.dto.ts`, `src/api/validators/auth.validator.ts`, `src/api/queries/auth/getUsuarioByIdentificador.query.ts`, `getUsuarioSesionById.query.ts`, `updateEstadoLoginUsuario.query.ts`.
- **Objetivo:** DTOs sin exposición de hashes/PII (`UsuarioSesionPublicaDTO = { nombre, rol }`), validador de login (allowlist, charset seguro en `identificador`, `password` ≤ 128 chars) y queries separadas con proyección explícita de columnas.
- **Criterio de cierre:** `npx astro check` sin errores.

### T10 — Servicio `auth.service` y sesión `HttpOnly` revocable
- **Herramientas:** skills `workers-best-practices` y `auditar-seguridad-api`.
- **Archivos:** `src/api/services/auth.service.ts`, `src/api/security/session.ts`.
- **Objetivo:** encapsular autenticación completa (anti-timing con hash *dummy*, bloqueo tras 5 intentos fallidos, reset en éxito y revocación vía `session_version`) y helpers de cookie `__Host-taller_session` (`HttpOnly`, `SameSite=Strict`, `Secure` en HTTPS, `Max-Age=14400`) + `getSessionFromRequest` / `requireAdminSession` validando firma, `exp`, `activo` y `session_version`.
- **Criterio de cierre:** `npx astro check` sin errores.

### T11 — Endpoints HTTP `/api/auth/login` y `/api/auth/logout`
- **Herramientas:** skill `nuevo-endpoint-api`, `Context7` (Astro API routes y cookies).
- **Archivos:** `src/pages/api/auth/login.ts`, `src/pages/api/auth/logout.ts`.
- **Objetivo:** controladores finos con `requestGuard` (límite 4 KB, `Origin`, `Content-Type`, `405`) delegando a `auth.service.ts`; `login` devuelve únicamente `{ data: { nombre, rol } }` y `logout` incrementa `session_version` en BD y borra cookie.
- **Criterio de cierre:** clave inválida devuelve `401` genérico; login válido devuelve `200` + cookie `HttpOnly; SameSite=Strict`; logout invalida realmente el token anterior.

### T12 — Controladores HTTP de `/api/cursos` (público) y `/api/admin/cursos` (admin)
- **Herramientas:** skills `nuevo-endpoint-api`, `auditar-seguridad-api`, `Context7`.
- **Archivos:** `src/pages/api/cursos/index.ts`, `src/pages/api/cursos/[id].ts`, `src/pages/api/admin/cursos/index.ts`, `src/pages/api/admin/cursos/[id].ts`.
- **Objetivo:** endpoints finos separados por namespace con `requestGuard`, `requireAdminSession` en `/api/admin/*` y `405` JSON en métodos no soportados.
- **Criterio de cierre:** `GET /api/cursos` devuelve `CursoPublicoDTO[]`, `GET /api/cursos/:id` inactivo devuelve `404`, `POST /api/admin/cursos` valida `401`/`403`/`415`/`413`/`400`/`201`.

### T13 — Layout base y CSS puro
- **Herramientas:** skill `modern-web-guidance`.
- **Archivos:** `src/styles/global.css`, `src/layouts/Layout.astro`.
- **Objetivo:** hoja de estilos en CSS puro (custom properties, responsive, accesibilidad y paleta cálida de taller de cerámica) y layout semántico con navegación entre `/` y `/admin`.
- **Criterio de cierre:** `npm run build` limpio.

### T14 — Landing SSG (`/`) y Server Island SSR
- **Herramientas:** `Context7` (Astro Server Islands `server:defer`), `modern-web-guidance`, `verificar-ssg-ssr`, `Chrome DevTools`.
- **Archivos:** `src/components/CursosDinamicos.astro`, `src/pages/index.astro`.
- **Objetivo:** landing estática con badge de **hora de build SSG** y `<CursosDinamicos server:defer>` consultando `getCursosPublicos` con `slot="fallback"` y badge de **hora de lectura SSR**.
- **Criterio de cierre:** en `npm run build && npm run preview`, recargar `/` mantiene fijo el timestamp SSG, actualiza el timestamp SSR y Network muestra el sub-request del island.

### T15 — Gate de login SSR en `/admin`
- **Herramientas:** `modern-web-guidance`, `Chrome DevTools`.
- **Archivos:** `src/components/AdminLoginForm.astro`, `src/pages/admin.astro`.
- **Objetivo:** `/admin` (`prerender = false`, `Cache-Control: no-store`) evalúa `getSessionFromRequest` en servidor; si no hay sesión `admin` vigente, renderiza solo el formulario de login; si hay sesión, muestra cabecera con botón **Cerrar sesión**.
- **Criterio de cierre:** sin sesión muestra login; iniciar sesión renderiza vista autenticada sin exponer la cookie en `document.cookie`; cerrar sesión revoca el token y vuelve al login.

### T16 — Panel CRUD de cursos en `/admin` (anti-XSS)
- **Herramientas:** `modern-web-guidance`, `Chrome DevTools`, `auditar-seguridad-api`.
- **Archivos:** `src/components/AdminCursosPanel.astro` + integración en `src/pages/admin.astro`.
- **Objetivo:** listar, crear, editar, pausar/activar y eliminar cursos consumiendo `/api/admin/cursos/*` con errores por campo visibles en UI, construyendo el DOM **exclusivamente con `textContent` / `createElement`** (prohibido `innerHTML`).
- **Criterio de cierre:** editar o pausar un curso en `/admin` refleja el cambio al instante al recargar `/` sin recompilar.

### T17 — `README.md` y verificación final de producción y seguridad
- **Herramientas:** skills `verificar-ssg-ssr`, `auditar-seguridad-api`, `Chrome DevTools`, `Supabase MCP` (`get_advisors`).
- **Archivos:** `README.md`.
- **Objetivo:** portada clara para GitHub + ejecución completa de los runbooks `verificar-ssg-ssr` y `auditar-seguridad-api` (`npm test`, `npm run build`, auditoría de credenciales en `dist/client/`, headers de seguridad y `get_advisors`).
