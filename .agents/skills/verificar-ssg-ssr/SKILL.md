---
name: verificar-ssg-ssr
description: >-
  Use this skill when verifying that the Astro SSG landing page, SSR Server
  Islands, /admin panel, /api endpoints, business rules, OWASP API security
  controls, and secret isolation work properly in production mode
  (npm run build + npm run preview).
---

# Verificación Real de SSG + SSR, Minibackend y Seguridad API

Usá este runbook para comprobar el comportamiento real de producción del proyecto. **Nunca valides SSG solo con `npm run dev`**, porque en desarrollo Astro renderiza todas las rutas bajo demanda.

## Pasos

1. **Compilar build de producción y ejecutar tests unitarios**
   ```powershell
   npm test
   npm run build
   ```
   - Confirmar que todos los tests (`node:test`) y la compilación terminan con código `0` sin errores de TypeScript.
   - Confirmar que Astro genera la landing `/` prerenderizada (estática) y el worker/bundle de servidor para `CursosDinamicos`, `/admin`, `/api/cursos/*`, `/api/admin/cursos/*` y `/api/auth/*`.

2. **Verificar aislamiento total de credenciales en `dist/client/`**
   - Comprobar que **ninguna** variable de entorno ni credencial de Supabase ni `SESSION_SECRET` aparece en el bundle de cliente:
   ```powershell
   Select-String -Path "dist\client\**\*" -Pattern "SUPABASE_URL|SUPABASE_PUBLISHABLE_KEY|SUPABASE_SERVICE_ROLE_KEY|SESSION_SECRET" -ErrorAction SilentlyContinue
   ```
   - El resultado esperado es vacío (cero coincidencias).

3. **Levantar preview de producción y validar SSG vs. SSR en `/`**
   ```powershell
   npm run preview
   ```
   - Abrir `/` en el navegador (o inspeccionar con Chrome DevTools) y recargar (`F5`) al menos dos veces:
     - El **badge SSG** (hora de compilación) debe mantenerse **idéntico** en todas las recargas.
     - El **badge SSR** dentro de `<CursosDinamicos server:defer />` debe **cambiar** en cada recarga.
     - En Network debe observarse el documento estático `/` seguido del sub-request automático del Server Island.

4. **Verificar flujo completo `/admin` (login SSR + cookie `HttpOnly`) → `/api/admin/cursos` → Supabase → `/`**
   - Abrir `/admin` sin sesión y confirmar que SSR renderiza solo el formulario de login y devuelve `Cache-Control: no-store`.
   - Iniciar sesión contra `POST /api/auth/login` con el usuario `admin` seed:
     - Confirmar que la respuesta solo expone `{ data: { nombre, rol } }` (sin `id`, `identificador`, `password_hash` ni `password_salt`).
     - Confirmar que se emite la cookie con `HttpOnly` y `SameSite=Strict` (no visible en `document.cookie`).
     - Confirmar que `/admin` consulta `GET /api/admin/cursos` y lista todos los cursos (activos y pausados).
   - Editar precio y horario de un curso existente (`PATCH /api/admin/cursos/:id` → `200 OK`), recargar `/` sin volver a compilar y confirmar el cambio inmediato en la landing.
   - Pausar un curso (`activo = false`):
     - Confirmar que desaparece de `/` y de `GET /api/cursos`.
     - Confirmar que `GET /api/cursos/:id` devuelve **`404 Not Found`** (sin oráculo de existencia) y que `GET /api/admin/cursos` sigue mostrándolo.
     - Restaurarlo a `activo = true` si era un curso seed.
   - Crear un curso de prueba (`POST /api/admin/cursos` → `201 Created`) y eliminarlo (`DELETE /api/admin/cursos/:id` → `200 OK` con `{ data: { id, eliminado: true } }`).
   - Ejecutar `POST /api/auth/logout` y comprobar **revocación real**: reenviar manualmente la cookie vieja contra `GET /api/admin/cursos` debe devolver `401 Unauthorized` (por incremento de `session_version`).

5. **Verificar reglas de negocio (`400`) y controles OWASP API**
   - **DTO público limpio:** confirmar que `GET /api/cursos` devuelve `CursoPublicoDTO` (sin `activo`, `creado_en` ni `actualizado_en`).
   - **Reglas de negocio y Anti-Mass Assignment (`400`):** con sesión admin válida, enviar a `POST /api/admin/cursos`:
     - Precio fuera de rango (`100`, `9999999`), día no permitido (`["Domingo"]`), días repetidos (`["Martes", "Martes"]`), horario fuera de rango (`06:00`–`08:00`) o duración inválida (`10:00`–`10:20`).
     - Payload con propiedades desconocidas (`{ ..., "id": "...", "creado_en": "2020-01-01" }`) → debe rechazar con `400 VALIDATION_ERROR`.
   - **Control de cabeceras y abusos HTTP:**
     - `POST /api/admin/cursos` sin cookie → `401 Unauthorized`.
     - `POST /api/admin/cursos` con `Content-Type: text/plain` → `415 Unsupported Media Type`.
     - `POST /api/admin/cursos` con payload > 16 KB → `413 Payload Too Large`.
     - `PUT /api/cursos` (método no soportado) → `405 Method Not Allowed` en JSON con header `Allow`.
     - Confirmar presencia de `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy` y ausencia de `Access-Control-Allow-Origin: *`.
   - **Autenticación segura:**
     - `POST /api/auth/login` con usuario inexistente o contraseña inválida devuelve el mismo `401 Unauthorized` genérico (`"Credenciales inválidas"`).

6. **Auditoría de Supabase y checklist de seguridad**
   - Ejecutar `get_advisors` (seguridad y rendimiento) vía Supabase MCP para confirmar cero advertencias en RLS, permisos y funciones.
   - Revisar el checklist de `.agents/skills/auditar-seguridad-api/SKILL.md`.
