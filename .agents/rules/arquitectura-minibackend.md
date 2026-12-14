---
trigger: always_on
description: Reglas de arquitectura SSG + SSR, separación estricta del minibackend en src/api/, validaciones realistas y CSS puro para este proyecto.
---

# Reglas de Arquitectura del Proyecto (SSG + SSR con Astro y Supabase)

Estas reglas aplican únicamente a este repositorio y deben respetarse en cualquier desarrollo o refactorización (en conjunto con `.agents/rules/seguridad-api-owasp.md`).

## 1. Aislamiento estricto del Minibackend (`src/api/`)
- Toda la lógica de servidor (configuración de entorno, clientes de Supabase, DTOs, validadores de reglas de negocio, servicios de dominio/auth, consultas a BD, seguridad de sesión/peticiones y manejo de errores) vive exclusivamente en `src/api/`.
- **Prohibido importar archivos de `src/api/` desde `<script>` de navegador o código cliente.** El navegador únicamente consume los endpoints HTTP bajo `/api/*` mediante `fetch`.
- No mezclar consultas SQL/Supabase ni lógica criptográfica directamente dentro de páginas `.astro` ni dentro de `src/pages/api/*`: siempre pasar por `src/api/queries/` o `src/api/services/`.

## 2. Separación por tipo de consulta
- Cada operación de base de datos se implementa en su propio archivo dentro de `src/api/queries/<entidad>/` (por ejemplo: `getCursos.query.ts`, `getCursoById.query.ts`, `createCurso.query.ts`, `updateCurso.query.ts`, `deleteCurso.query.ts`).
- No agrupar múltiples operaciones CRUD en un único archivo monolítico.
- Proyectar siempre columnas explícitas (prohibido `SELECT *` / `RETURNING *` / `.select('*')`).

## 3. Controladores HTTP finos (`src/pages/api/`) y separación de namespaces
- Todo archivo dentro de `src/pages/api/` debe exportar `export const prerender = false`.
- Su responsabilidad se limita a: validar origen/cabeceras/tamaño (`src/api/security/requestGuard.ts`), verificar autorización (`src/api/security/session.ts`), invocar validadores y servicios/queries de `src/api/` y devolver respuestas JSON uniformes (`src/api/errors/apiError.ts`).
- Mantener namespaces separados:
  - `/api/cursos/*`: solo lectura pública (cliente publishable + RLS + `CursoPublicoDTO`).
  - `/api/admin/cursos/*`: gestión administrativa (siempre `requireAdminSession` + `Cache-Control: no-store` + `CursoAdminDTO`).
  - `/api/auth/*`: login y logout delegados a `src/api/services/auth.service.ts` (`Cache-Control: no-store`).

## 4. DTOs y validación en doble capa
- Las filas de PostgreSQL (`*Row` en `snake_case`) **nunca** salen de `src/api/` hacia `src/pages/api/*`, páginas `.astro` ni respuestas HTTP. Siempre se transforman a DTOs (`camelCase`) en `src/api/dto/` separados por contexto (`CursoPublicoDTO` vs. `CursoAdminDTO`, `UsuarioSesionPublicaDTO`).
- Todo payload de entrada se valida rechazando propiedades desconocidas y se traduce a columnas de BD únicamente mediante mappers de entrada explícitos (`mapCrear*DtoToInsert`, `mapActualizar*DtoToUpdate`).
- Toda regla de negocio que garantice datos realistas (días válidos sin duplicados ni `NULL`s, rango horario exacto sin segundos, duración, precio y cupo) se valida primero en `src/api/validators/` y se respalda con `CHECK` constraints/funciones en PostgreSQL (`supabase/schema.sql`).

## 5. Seguridad y variables de entorno
- Ninguna credencial de Supabase ni `SESSION_SECRET` lleva prefijo `PUBLIC_`.
- Leer variables siempre a través de `src/api/config/env.ts` (compatible con `.env` local y `locals.runtime.env` de Cloudflare Workers).
- Usar cliente público/publishable (sujeto a RLS y mínimo privilegio) para lecturas públicas y reservar el cliente administrativo (`SUPABASE_SERVICE_ROLE_KEY`) solo para lecturas privadas (`public.usuarios`, cursos inactivos) y escrituras autorizadas mediante sesión admin verificada en servidor (`requireAdminSession` con validación de firma, `exp` y `session_version`).
- Hashear contraseñas y firmar sesiones exclusivamente con la Web Crypto API nativa (`crypto.subtle`: PBKDF2-SHA256 y HMAC-SHA256 con comparación en tiempo constante) y nunca exponer `password_hash`, `password_salt`, ni PII innecesaria en DTOs o cookies.

## 6. Convivencia SSG + SSR, anti-XSS y CSS puro
- La landing `/` (`src/pages/index.astro`) permanece **SSG** (prerender estático por defecto); los datos dinámicos de BD se inyectan mediante Server Islands (`server:defer`).
- El panel `/admin` (`src/pages/admin.astro`) usa `export const prerender = false` (SSR) con `Cache-Control: no-store`.
- En scripts del navegador está prohibido usar `innerHTML`, `outerHTML`, `insertAdjacentHTML` o `set:html` con datos provenientes de la API (usar siempre `textContent` / APIs del DOM).
- Usar únicamente **CSS puro** (`src/styles/global.css` y estilos scoped de Astro). No agregar Tailwind CSS ni librerías de UI externas.
