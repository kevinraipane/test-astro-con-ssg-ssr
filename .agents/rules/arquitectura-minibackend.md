---
trigger: always_on
description: Reglas de arquitectura SSG + SSR, separación estricta del minibackend en src/api/, validaciones realistas y CSS puro para este proyecto.
---

# Reglas de Arquitectura del Proyecto (SSG + SSR con Astro y Supabase)

Estas reglas aplican únicamente a este repositorio y deben respetarse en cualquier desarrollo o refactorización.

## 1. Aislamiento estricto del Minibackend (`src/api/`)
- Toda la lógica de servidor (configuración de entorno, clientes de Supabase, DTOs, validadores de reglas de negocio, consultas a BD, autenticación admin y manejo de errores) vive exclusivamente en `src/api/`.
- **Prohibido importar archivos de `src/api/` desde `<script>` de navegador o código cliente.** El navegador únicamente consume los endpoints HTTP bajo `/api/*` mediante `fetch`.
- No mezclar consultas SQL/Supabase directamente dentro de páginas `.astro` ni dentro de `src/pages/api/*`: siempre pasar por `src/api/queries/`.

## 2. Separación por tipo de consulta
- Cada operación de base de datos se implementa en su propio archivo dentro de `src/api/queries/<entidad>/` (por ejemplo: `getCursos.query.ts`, `getCursoById.query.ts`, `createCurso.query.ts`, `updateCurso.query.ts`, `deleteCurso.query.ts`).
- No agrupar múltiples operaciones CRUD en un único archivo monolítico.

## 3. Controladores HTTP finos (`src/pages/api/`)
- Todo archivo dentro de `src/pages/api/` debe exportar `export const prerender = false`.
- Su responsabilidad se limita a: leer la petición HTTP, verificar autorización (`src/api/security/`), invocar validadores/queries de `src/api/` y devolver respuestas JSON uniformes (`src/api/errors/apiError.ts`).

## 4. DTOs y validación en doble capa
- Las filas de PostgreSQL (`snake_case`) siempre se transforman a DTOs (`camelCase`) en `src/api/dto/` antes de salir al frontend o a una respuesta HTTP.
- Toda regla de negocio que garantice datos realistas (días válidos, rango horario, duración, precio y cupo) se valida primero en `src/api/validators/` y se respalda con `CHECK` constraints en PostgreSQL (`supabase/schema.sql`).

## 5. Seguridad y variables de entorno
- Ninguna credencial de Supabase ni `SESSION_SECRET` lleva prefijo `PUBLIC_`.
- Leer variables siempre a través de `src/api/config/env.ts` (compatible con `.env` local y `locals.runtime.env` de Cloudflare Workers).
- Usar cliente público/publishable (sujeto a RLS) para lecturas públicas y reservar el cliente administrativo (`SUPABASE_SERVICE_ROLE_KEY`) solo para lecturas privadas (`public.usuarios`, cursos inactivos) y escrituras autorizadas mediante sesión admin en cookie `HttpOnly` (`requireAdminSession` en `src/api/security/session.ts`).
- Hashear contraseñas y firmar sesiones exclusivamente con la Web Crypto API nativa (`crypto.subtle`: PBKDF2-SHA256 y HMAC-SHA256) y nunca exponer `password_hash` ni `password_salt` en DTOs.

## 6. Convivencia SSG + SSR y CSS puro
- La landing `/` (`src/pages/index.astro`) permanece **SSG** (prerender estático por defecto); los datos dinámicos de BD se inyectan mediante Server Islands (`server:defer`).
- El panel `/admin` (`src/pages/admin.astro`) usa `export const prerender = false` (SSR).
- Usar únicamente **CSS puro** (`src/styles/global.css` y estilos scoped de Astro). No agregar Tailwind CSS ni librerías de UI externas.
