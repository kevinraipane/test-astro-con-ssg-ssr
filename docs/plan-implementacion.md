# Plan de Implementación por Tasks Atómicas (< 200 líneas por commit/PR)

## Resumen de Decisiones Confirmadas

- **Raíz del proyecto:** directorio raíz del repositorio (`.`)
- **Repositorio GitHub:** https://github.com/kevinraipane/test-astro-con-ssg-ssr
- **Documentación:** carpeta `/docs` (`arquitectura.md`, `reglas-de-negocio-y-bd.md`, `autenticacion-admin.md`, `plan-implementacion.md`) + `README.md` orientado a GitHub
- **Estilos:** **CSS puro** (sin Tailwind ni librerías CSS externas)
- **Base de datos:** crear proyecto nuevo en **Supabase** vía MCP (organización detectada: **`ARK dev`**, nombre sugerido: `taller-ceramica-ssg-ssr`, región sugerida: `sa-east-1`)
- **Alcance de datos:** tabla **`public.cursos`** (días, horarios, precios, cupo, estado activo con reglas de negocio realistas en doble capa) + tabla mínima **`public.usuarios`** (1 usuario `admin` en el seed con hash PBKDF2 y RLS cerrado)
- **Autenticación:** login real en SSR contra Supabase con cookie `HttpOnly` firmada (`taller_session`, Web Crypto API `crypto.subtle`) y verificación por `rol = 'admin'`
- **Estructura backend:** carpeta **`src/api/`** desacoplada en servidor (`config/`, `dto/`, `validators/`, `queries/`, `security/`, `errors/`) + controladores HTTP finos en `src/pages/api/`
- **Política de commits/PRs:** cada task apunta a **≤ 200 líneas de código escrito a mano** (excluyendo lockfiles autogenerados como `package-lock.json`) y deja el proyecto compilando antes de pasar a la siguiente.
- **Regla siempre activa:** `.agents/rules/arquitectura-minibackend.md` aplica automáticamente en todas las tasks.

---

## Mapa de Tasks (16 commits pequeños)

| # | Commit sugerido | Archivos principales | Est. líneas | Skills / MCP / TDD | Verificación |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **T01** | `chore: inicializar proyecto Astro con adaptador Cloudflare` | `package.json`, `astro.config.mjs`, `wrangler.jsonc`, `tsconfig.json`, `.env.example`, `src/env.d.ts` | ~90* | `Context7` (Astro 5), `frameworks-on-cloudflare`, `workers.md` | `npm run build` |
| **T02** | `feat(db): proyecto Supabase, esquema SQL, RLS, seed y hash-password` | `supabase/schema.sql`, `scripts/hash-password.mjs` + setup en Supabase | ~150 | `Supabase MCP` (`create_project`, `execute_sql`, `get_advisors`), `supabase`, `supabase-postgres-best-practices` | `get_advisors` + query seed |
| **T03** | `feat(api): config de env, clientes Supabase y manejo ApiError` | `src/api/config/env.ts`, `supabase.ts`, `src/api/errors/apiError.ts` | ~130 | `Context7` (`@supabase/supabase-js`), `nuevo-endpoint-api` | `npx astro check` |
| **T04** | `feat(api): DTOs y mappers de cursos` | `src/api/dto/curso.dto.ts`, script `test` en `package.json` | ~85 | `nuevo-endpoint-api` | `npx astro check` |
| **T05** | `feat(api): validadores de reglas de negocio de cursos (TDD)` | `tests/curso.validator.test.ts`, `src/api/validators/curso.validator.ts` | ~190 | **TDD (`node:test`)**, `nuevo-endpoint-api` | `npm test` (Red → Green) |
| **T06** | `feat(api): queries de lectura de cursos` | `src/api/queries/cursos/getCursos.query.ts`, `getCursoById.query.ts` | ~85 | `nuevo-endpoint-api`, `supabase` | `npx astro check` |
| **T07** | `feat(api): queries de escritura de cursos` | `src/api/queries/cursos/createCurso.query.ts`, `updateCurso.query.ts`, `deleteCurso.query.ts` | ~145 | `nuevo-endpoint-api`, `supabase` | `npx astro check` |
| **T08** | `feat(auth): crypto PBKDF2 y HMAC con Web Crypto API (TDD)` | `tests/crypto.test.ts`, `src/api/security/crypto.ts` | ~135 | **TDD (`node:test`)**, `workers-best-practices` | `npm test` (Red → Green) |
| **T09** | `feat(auth): sesión HttpOnly, DTO, validador y query de usuario` | `session.ts`, `usuario.dto.ts`, `auth.validator.ts`, `getUsuarioByIdentificador.query.ts` | ~150 | `nuevo-endpoint-api`, `workers-best-practices` | `npx astro check` |
| **T10** | `feat(auth): endpoints HTTP /api/auth/login y /api/auth/logout` | `src/pages/api/auth/login.ts`, `src/pages/api/auth/logout.ts` | ~80 | `nuevo-endpoint-api`, `Context7` (Astro endpoints/cookies) | `POST /api/auth/login` (`401`/`200`) |
| **T11** | `feat(api): endpoints HTTP REST de /api/cursos` | `src/pages/api/cursos/index.ts`, `src/pages/api/cursos/[id].ts` | ~150 | `nuevo-endpoint-api`, `Context7` | `GET 200`, `POST 401/400/201` |
| **T12** | `feat(ui): layout base y estilos en CSS puro` | `src/styles/global.css`, `src/layouts/Layout.astro` | ~195 | `modern-web-guidance` | `npm run build` |
| **T13** | `feat(ui): landing SSG (/) y Server Island SSR de cursos` | `src/components/CursosDinamicos.astro`, `src/pages/index.astro` | ~175 | `Context7` (Server Islands), `modern-web-guidance`, `verificar-ssg-ssr`, `Chrome DevTools` | `build + preview`: SSG fijo vs SSR vivo |
| **T14** | `feat(ui): login SSR en /admin y vista protegida base` | `src/components/AdminLoginForm.astro`, `src/pages/admin.astro` | ~150 | `modern-web-guidance`, `Chrome DevTools` | Login/Logout SSR con cookie `HttpOnly` |
| **T15** | `feat(ui): panel CRUD de cursos en /admin` | `src/components/AdminCursosPanel.astro` + integración en `admin.astro` | ~190 | `modern-web-guidance`, `Chrome DevTools` | Ciclo completo `/admin` → `/` |
| **T16** | `docs: README para GitHub y verificación final SSG + SSR` | `README.md` | ~120 | `verificar-ssg-ssr`, `Chrome DevTools`, `Supabase MCP` (`get_advisors`) | Runbook `verificar-ssg-ssr` + `npm test` |

*\*En T01 no se contabiliza `package-lock.json` al ser autogenerado por npm.*

---

## Detalle de cada Task

### T01 — Inicializar proyecto Astro + adaptador Cloudflare
- **Herramientas:** `Context7` (Astro 5 + `@astrojs/cloudflare`), `frameworks-on-cloudflare`, regla `workers.md`.
- **Archivos:** `package.json`, `tsconfig.json`, `astro.config.mjs`, `wrangler.jsonc`, `.env.example`, `src/env.d.ts`.
- **Objetivo:** dejar Astro 5 + TypeScript estricto + `@astrojs/cloudflare` + `@supabase/supabase-js` configurados en modo estático por defecto (`output: 'static'`) y `wrangler.jsonc` con `compatibility_date` actual y observabilidad habilitada (`logs` + `traces`).
- **Criterio de cierre:** `npm run build` termina sin errores.

### T02 — Proyecto en Supabase, esquema SQL y seed
> [!IMPORTANT]
> **Confirmación previa para Supabase MCP:**
> - **Organización:** `ARK dev`
> - **Nombre:** `taller-ceramica-ssg-ssr`
> - **Región:** `sa-east-1` (São Paulo)

- **Herramientas:** `Supabase MCP` (`create_project`, `get_project`, `execute_sql`, `get_advisors`, `get_project_url`, `get_publishable_keys`), skills `supabase` y `supabase-postgres-best-practices`.
- **Archivos:** `supabase/schema.sql`, `scripts/hash-password.mjs` (utilidad reproducible para generar hash/salt PBKDF2 sin guardar contraseñas en texto plano).
- **Acciones:** crear proyecto vía MCP, esperar `ACTIVE_HEALTHY`, aplicar tablas `public.cursos` y `public.usuarios` con `CHECK` constraints, índice parcial, trigger `SECURITY INVOKER`, políticas RLS y seed (3 cursos + 1 usuario `admin`), y configurar `.env` local.
- **Criterio de cierre:** `get_advisors` (seguridad y rendimiento) limpio y consulta de verificación sobre ambas tablas.

### T03 — Infraestructura del minibackend (`config/` y `errors/`)
- **Herramientas:** `Context7` (`@supabase/supabase-js`), skill `nuevo-endpoint-api`.
- **Archivos:** `src/api/config/env.ts`, `src/api/config/supabase.ts`, `src/api/errors/apiError.ts`.
- **Objetivo:** lectura centralizada de variables (`.env` local y `locals.runtime.env` de Cloudflare), fábricas de clientes Supabase (público/publishable vs. admin) y respuestas JSON uniformes (`jsonOk` / `jsonError`).
- **Criterio de cierre:** `npx astro check` sin errores.

### T04 — DTOs y mappers de cursos
- **Herramientas:** skill `nuevo-endpoint-api`.
- **Archivos:** `src/api/dto/curso.dto.ts`, script `"test"` en `package.json`.
- **Objetivo:** definir `CursoRow`, `CursoDTO`, `CrearCursoDTO`, `ActualizarCursoDTO` y mappers puros (`mapRowToCursoDTO`, formateo de días y horarios) y dejar listo `npm test` con `node:test`.
- **Criterio de cierre:** `npx astro check` sin errores.

### T05 — Validadores de reglas de negocio de cursos (TDD)
- **Herramientas:** **TDD estricto (`node:test`)**, skill `nuevo-endpoint-api`.
- **Archivos:** `tests/curso.validator.test.ts` (primero), `src/api/validators/curso.validator.ts` (después).
- **Objetivo:** escribir primero los tests de casos válidos e inválidos (UUID, nombre, descripción, días `Lunes`–`Sábado` sin duplicados, rango horario `08:00`–`22:00`, duración `60`–`240` min, precio ARS `5000`–`500000`, cupo `1`–`30` y actualización parcial), verificar que fallan (Red) y luego implementar el validador hasta que todos pasen (Green).
- **Criterio de cierre:** `npm test` al 100 % y `npx astro check` sin errores.

### T06 — Queries de lectura de cursos
- **Herramientas:** skills `nuevo-endpoint-api` y `supabase`.
- **Archivos:** `src/api/queries/cursos/getCursos.query.ts`, `src/api/queries/cursos/getCursoById.query.ts`.
- **Objetivo:** separar consultas de lectura pública (cliente publishable + RLS) y administrativa (todos los cursos para `/admin`).
- **Criterio de cierre:** `npx astro check` sin errores.

### T07 — Queries de escritura de cursos
- **Herramientas:** skills `nuevo-endpoint-api` y `supabase`.
- **Archivos:** `src/api/queries/cursos/createCurso.query.ts`, `src/api/queries/cursos/updateCurso.query.ts`, `src/api/queries/cursos/deleteCurso.query.ts`.
- **Objetivo:** implementar `INSERT`, `UPDATE` parcial (combinando estado actual en BD para revalidar coherencia de horarios) y `DELETE` usando cliente administrativo.
- **Criterio de cierre:** `npx astro check` sin errores.

### T08 — Utilidades criptográficas PBKDF2 y HMAC (TDD)
- **Herramientas:** **TDD estricto (`node:test`)**, skill `workers-best-practices`.
- **Archivos:** `tests/crypto.test.ts` (primero), `src/api/security/crypto.ts` (después).
- **Objetivo:** escribir primero los tests de hash/verificación PBKDF2-SHA256 y firma/verificación/expiración de tokens HMAC-SHA256 con Web Crypto API nativa (`crypto.subtle`), verificar fallo (Red) e implementar hasta pasar (Green).
- **Criterio de cierre:** `npm test` al 100 % y `npx astro check` sin errores.

### T09 — Sesión `HttpOnly`, DTO, validador y query de usuario
- **Herramientas:** skills `nuevo-endpoint-api` y `workers-best-practices`.
- **Archivos:** `src/api/security/session.ts`, `src/api/dto/usuario.dto.ts`, `src/api/validators/auth.validator.ts`, `src/api/queries/auth/getUsuarioByIdentificador.query.ts`.
- **Objetivo:** emitir/leer/limpiar cookie `taller_session` (`HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS), guard `requireAdminSession`, DTO seguro sin hash/salt y consulta a `public.usuarios` con cliente administrativo.
- **Criterio de cierre:** `npx astro check` sin errores.

### T10 — Endpoints HTTP `/api/auth/login` y `/api/auth/logout`
- **Herramientas:** skill `nuevo-endpoint-api`, `Context7` (Astro API routes y cookies).
- **Archivos:** `src/pages/api/auth/login.ts`, `src/pages/api/auth/logout.ts`.
- **Objetivo:** validar credenciales contra `public.usuarios` (`PBKDF2`), emitir cookie `HttpOnly` en login y limpiarla en logout.
- **Criterio de cierre:** login con clave inválida devuelve `401`; con usuario `admin` devuelve `200` + `Set-Cookie: taller_session=...; HttpOnly`.

### T11 — Controladores HTTP de `/api/cursos`
- **Herramientas:** skill `nuevo-endpoint-api`, `Context7`.
- **Archivos:** `src/pages/api/cursos/index.ts`, `src/pages/api/cursos/[id].ts`.
- **Objetivo:** controladores finos (`prerender = false`) para `GET`, `POST`, `PATCH` y `DELETE` delegando en `src/api/`.
- **Criterio de cierre:** `GET /api/cursos` devuelve `200`, `POST` sin cookie devuelve `401`, `POST` con datos irrealistas devuelve `400` con `error.fields`.

### T12 — Layout base y CSS puro
- **Herramientas:** skill `modern-web-guidance`.
- **Archivos:** `src/styles/global.css`, `src/layouts/Layout.astro`.
- **Objetivo:** hoja de estilos en CSS puro (custom properties, responsive, accesibilidad y paleta cálida de taller de cerámica) y layout semántico con navegación entre `/` y `/admin`.
- **Criterio de cierre:** `npm run build` limpio.

### T13 — Landing SSG (`/`) y Server Island SSR
- **Herramientas:** `Context7` (Astro Server Islands `server:defer`), `modern-web-guidance`, `verificar-ssg-ssr`, `Chrome DevTools`.
- **Archivos:** `src/components/CursosDinamicos.astro`, `src/pages/index.astro`.
- **Objetivo:** landing estática con badge de **hora de build SSG** y `<CursosDinamicos server:defer>` con `slot="fallback"` y badge de **hora de lectura SSR**.
- **Criterio de cierre:** en `npm run build && npm run preview`, recargar `/` mantiene fijo el timestamp SSG, actualiza el timestamp SSR y Network en DevTools muestra el sub-request del island.

### T14 — Gate de login SSR en `/admin`
- **Herramientas:** `modern-web-guidance`, `Chrome DevTools`.
- **Archivos:** `src/components/AdminLoginForm.astro`, `src/pages/admin.astro`.
- **Objetivo:** `/admin` (`prerender = false`) evalúa `getSessionFromRequest` en servidor; si no hay sesión `admin`, renderiza únicamente el formulario de login; si hay sesión, muestra cabecera con botón **Cerrar sesión**.
- **Criterio de cierre:** entrar sin sesión muestra login; iniciar sesión renderiza la vista autenticada sin exponer `taller_session` en `document.cookie`; cerrar sesión vuelve al login.

### T15 — Panel CRUD de cursos en `/admin`
- **Herramientas:** `modern-web-guidance`, `Chrome DevTools`.
- **Archivos:** `src/components/AdminCursosPanel.astro` + integración en `src/pages/admin.astro`.
- **Objetivo:** listar todos los cursos (activos y pausados), crear nuevos (checkboxes de días + `<input type="time">` + precio + cupo), editar, pausar/activar y eliminar consumiendo `/api/cursos` con errores por campo visibles en UI.
- **Criterio de cierre:** editar o pausar un curso en `/admin` refleja el cambio al instante al recargar `/` sin recompilar.

### T16 — `README.md` y verificación final de producción
- **Herramientas:** skill `verificar-ssg-ssr`, `Chrome DevTools`, `Supabase MCP` (`get_advisors`).
- **Archivos:** `README.md`.
- **Objetivo:** portada clara para GitHub (objetivo del proyecto, diagrama SSG vs. SSR, guía rápida de setup y links a `/docs`) + ejecución completa del runbook `.agents/skills/verificar-ssg-ssr/SKILL.md` (incluyendo `npm test`, `npm run build`, auditoría de secretos en `dist/` y `get_advisors`).
