---
name: auditar-seguridad-api
description: >-
  Use this skill to audit API endpoints, DTOs, validators, SQL schemas, auth
  flows, HTTP headers, and frontend fetch integrations against OWASP API
  Security Top 10 and this project's security rules before closing a task or PR.
---

# Auditoría de Seguridad de APIs y Minibackend

Ejecutá este checklist antes de cerrar cualquier tarea que cree o modifique endpoints HTTP, DTOs, validadores, queries, autenticación o esquema SQL.

## Referencias obligatorias
- Regla OWASP API: [.agents/rules/seguridad-api-owasp.md](../../rules/seguridad-api-owasp.md)
- Regla de arquitectura: [.agents/rules/arquitectura-minibackend.md](../../rules/arquitectura-minibackend.md)

## Checklist de Auditoría

### 1. Aislamiento de Entidades y DTOs (OWASP API3)
- [ ] Ningún archivo en `src/pages/api/` ni en `src/components/` o `src/pages/*.astro` importa ni recibe tipos `*Row`.
- [ ] Ninguna query usa `.select('*')`, `SELECT *` ni `RETURNING *`; todas proyectan columnas explícitas.
- [ ] Las rutas públicas (`/api/cursos*`) devuelven `CursoPublicoDTO` (sin `activo` ni timestamps internos); las rutas admin (`/api/admin/*`) devuelven `CursoAdminDTO`.
- [ ] `/api/auth/login` devuelve únicamente `{ data: { nombre, rol } }` (nunca `password_hash`, `password_salt`, `id` interno ni `identificador`/DNI).
- [ ] Todo endpoint `POST`/`PATCH` rechaza propiedades desconocidas (`400`), bloquea `__proto__`/`constructor`/`prototype` y construye el objeto de escritura mediante un mapper de entrada explícito (nunca `...body`).

### 2. Autorización y Separación de Rutas (OWASP API1 & API5)
- [ ] No existen rutas duales ni flags como `?todos=1` que mezclen cliente público y `service_role`.
- [ ] Toda ruta bajo `src/pages/api/admin/` ejecuta `requireAdminSession(request, env)` como primera acción antes de leer o escribir datos.
- [ ] `GET /api/cursos/:id` devuelve el mismo `404 NOT_FOUND` tanto para UUID inexistente como para curso inactivo (`activo = false`).

### 3. Anti-Inyección y Validación en Doble Capa
- [ ] Ninguna query interpola datos de usuario en `.or()`, `.filter()` ni SQL dinámico.
- [ ] Todo parámetro `:id` se valida como UUID antes de consultar Supabase.
- [ ] Los campos de texto rechazan caracteres de control (`\x00-\x1F`, `\x7F`) y respetan longitudes máximas.
- [ ] Toda regla de negocio (incluyendo días sin duplicados ni `NULL`s y horarios sin segundos) tiene respaldo real en `CHECK`/triggers de PostgreSQL (`supabase/schema.sql`).
- [ ] Ningún script cliente usa `innerHTML`, `outerHTML`, `insertAdjacentHTML` ni `set:html` con datos de la API.

### 4. Autenticación, Criptografía y Defensa DoS (OWASP API2 & API4)
- [ ] `src/pages/api/auth/login.ts` delega en `src/api/services/auth.service.ts` y nunca accede a `password_hash`/`password_salt`.
- [ ] La verificación de hashes y firmas es en tiempo constante (sin `===`); el login ejecuta hash PBKDF2 *dummy* si el usuario no existe, está inactivo o está bloqueado.
- [ ] Existen límites de tamaño de payload (`413`), longitud máxima de `password` (`128` chars), bloqueo por intentos fallidos en BD y `LIMIT` en queries de listado.
- [ ] El token de sesión verifica `exp`, `iat` y `session_version` en servidor; `POST /api/auth/logout` incrementa `session_version` en BD y borra la cookie.

### 5. HTTP, CSRF, Cabeceras, Errores y Logs (OWASP API8)
- [ ] `POST`/`PATCH`/`DELETE` verifican `Origin`/`Sec-Fetch-Site` y `Content-Type: application/json` (`415`), y los endpoints responden `405` JSON a verbos no permitidos.
- [ ] La cookie usa `HttpOnly; SameSite=Strict; Path=/` (más `Secure` y prefijo `__Host-` en HTTPS).
- [ ] Las respuestas incluyen `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `CSP` y `Cache-Control: no-store` en `/admin`, `/api/auth/*` y `/api/admin/*`.
- [ ] No se agregan cabeceras CORS permisivas (`Access-Control-Allow-Origin: *`).
- [ ] Los errores de Postgres (`23514`, `23505`, `22P02`, etc.) se mapean a `ApiError` genéricos sin filtrar mensajes SQL ni nombres de tablas/constraints.
- [ ] Ningún `console.log` o trace registra contraseñas, cookies, tokens ni variables de entorno.
