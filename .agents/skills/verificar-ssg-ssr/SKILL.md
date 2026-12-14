---
name: verificar-ssg-ssr
description: >-
  Use this skill when verifying that the Astro SSG landing page, SSR Server
  Islands, /admin panel, /api endpoints, business rules, and secret isolation
  work properly in production mode (npm run build + npm run preview).
---

# Verificación Real de SSG + SSR y Minibackend

Usá este runbook para comprobar el comportamiento real de producción del proyecto. **Nunca valides SSG solo con `npm run dev`**, porque en desarrollo Astro renderiza todas las rutas bajo demanda.

## Pasos

1. **Compilar build de producción**
   ```powershell
   npm run build
   ```
   - Confirmar que la compilación termina con código `0` y sin errores de TypeScript.
   - Confirmar que Astro genera la landing `/` prerenderizada (estática) y el worker/bundle de servidor para `CursosDinamicos`, `/admin` y `/api/cursos/*`.

2. **Verificar aislamiento de secretos en `dist/`**
   - Buscar en el directorio compilado de cliente que no aparezcan cadenas sensibles (`SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` ni el valor real de las claves secretas del `.env`).
   ```powershell
   Select-String -Path "dist\client\**\*" -Pattern "SUPABASE_SERVICE_ROLE_KEY|SESSION_SECRET" -ErrorAction SilentlyContinue
   ```
   - El resultado esperado es vacío (cero coincidencias).

3. **Levantar preview de producción y validar SSG vs. SSR en `/`**
   ```powershell
   npm run preview
   ```
   - Abrir `/` en el navegador (o inspeccionar con Chrome DevTools) y recargar (`F5`) al menos dos veces:
     - El **badge SSG** (hora de compilación) debe mantenerse **idéntico** en todas las recargas.
     - El **badge SSR** dentro de `<CursosDinamicos server:defer />` debe **cambiar** en cada recarga.
     - En la pestaña Network de DevTools debe observarse el documento estático `/` seguido del sub-request automático del Server Island.

4. **Verificar flujo completo `/admin` (login SSR + cookie `HttpOnly`) → `/api/cursos` → Supabase → `/`**
   - Abrir `/admin` sin sesión y confirmar que SSR renderiza el formulario de login (sin exponer datos ni controles del panel).
   - Iniciar sesión contra `POST /api/auth/login` con el usuario `admin` seed, comprobar que se emite cookie `taller_session` con atributo `HttpOnly` (no visible en `document.cookie`) y que `/admin` lista todos los cursos.
   - Editar precio y horario de un curso existente (`PATCH /api/cursos/:id` → `200 OK`), recargar `/` sin volver a compilar y confirmar el cambio inmediato en la landing.
   - Pausar un curso (`activo = false`), recargar `/` para comprobar que se oculta de la landing y confirmar que sigue visible en `/admin`. Luego restaurarlo si era un curso seed.
   - Crear un curso de prueba (`POST /api/cursos` → `201 Created`) y eliminarlo (`DELETE /api/cursos/:id` → `200 OK`).
   - Probar `POST /api/auth/logout` y verificar que recargar `/admin` vuelve a pedir login.

5. **Verificar reglas de negocio (`400`) y seguridad (`401`)**
   - Enviar a `POST /api/cursos` (con sesión admin válida) casos inválidos y confirmar `400 Bad Request` con `error.fields`:
     - Precio fuera de rango (ej. `100` o `9999999`).
     - Día no permitido (ej. `["Domingo"]`) o días repetidos.
     - Horario fuera de rango (`06:00`–`08:00`) o duración menor a 60 min / mayor a 240 min (`10:00`–`10:20`).
   - Enviar `POST /api/cursos` sin cookie de sesión y confirmar `401 Unauthorized`.
   - Enviar `POST /api/auth/login` con contraseña inválida y confirmar `401 Unauthorized`.

6. **Auditoría de Supabase (si hubo cambios en SQL/RLS)**
   - Ejecutar el advisor de seguridad y rendimiento (`get_advisors` vía Supabase MCP) para confirmar que RLS, permisos y funciones no presentan advertencias.
