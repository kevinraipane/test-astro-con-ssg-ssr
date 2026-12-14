---
name: nuevo-endpoint-api
description: >-
  Use this skill when adding a new query, entity, or HTTP endpoint to the
  server-side minibackend under src/api/ and src/pages/api/ in this project.
  Enforces DTO separation, business-rule validators, per-operation query files,
  thin Astro route handlers, and error-case verification.
---

# Nuevo Endpoint y Consulta en el Minibackend (`src/api/`)

Seguí este procedimiento cada vez que agregues una nueva consulta, operación o recurso al minibackend de este proyecto.

## Referencias del proyecto
- Arquitectura general: [docs/arquitectura.md](../../../docs/arquitectura.md)
- Reglas de negocio, BD y DTOs: [docs/reglas-de-negocio-y-bd.md](../../../docs/reglas-de-negocio-y-bd.md)
- Autenticación SSR y `public.usuarios`: [docs/autenticacion-admin.md](../../../docs/autenticacion-admin.md)

## Pasos

1. **Definir o actualizar el DTO (`src/api/dto/<entidad>.dto.ts`)**
   - Separar el tipo de fila de base de datos (`*Row` en `snake_case`) del DTO de salida (`*DTO` en `camelCase`) y los DTOs de entrada (`Crear*DTO`, `Actualizar*DTO`).
   - Incluir funciones puras de mapeo (`mapRowTo*DTO`) sin efectos secundarios ni llamadas a Supabase.

2. **Definir reglas de negocio (`src/api/validators/<entidad>.validator.ts`)**
   - Validar tipos, rangos realistas, formatos estrictos y consistencia entre campos (por ejemplo, `horaFin > horaInicio` y duración válida).
   - Acumular errores por campo en un mapa `Record<string, string>` y lanzar `ApiError` con código `400` (`VALIDATION_ERROR`) cuando haya fallos.
   - Si agregás una regla nueva que afecta columnas de BD, reflejarla también como `CHECK` constraint en `supabase/schema.sql` y en Supabase.

3. **Crear el archivo de consulta separado (`src/api/queries/<entidad>/<operacion>.query.ts`)**
   - Un archivo por tipo de operación (`get*.query.ts`, `create*.query.ts`, `update*.query.ts`, `delete*.query.ts`).
   - Recibir `env` explícitamente para construir el cliente desde `src/api/config/supabase.ts`:
     - Lectura pública: cliente público/publishable (respeta RLS).
     - Lectura administrativa o escritura (`INSERT`/`UPDATE`/`DELETE`): cliente administrativo.
   - En operaciones `PATCH` que involucren reglas entre dos campos (como horarios), leer primero el estado actual en BD para validar la combinación resultante.
   - Devolver siempre DTOs mapeados (nunca filas crudas de Postgres ni errores internos sin envolver en `ApiError`).

4. **Exponer el controlador HTTP fino (`src/pages/api/<entidad>/...`)**
   - Declarar `export const prerender = false;` al inicio del archivo.
   - Para rutas privadas o escrituras, ejecutar `requireAdminSession(request, env)` desde `src/api/security/session.ts` (valida cookie `HttpOnly` firmada y `rol === 'admin'`).
   - Parsear el cuerpo JSON controlando JSON malformado (`400`).
   - Llamar al validador y a la query correspondiente dentro de un bloque `try/catch` y responder usando `jsonOk` / `jsonError` de `src/api/errors/apiError.ts`.

5. **Verificar el nuevo endpoint**
   - Probar el caso exitoso (`200 OK` o `201 Created`) y confirmar la estructura del DTO devuelto (nunca exponer `password_hash` ni `password_salt`).
   - Probar un payload inválido y confirmar `400 Bad Request` con `error.code === "VALIDATION_ERROR"` y `error.fields`.
   - Si la ruta es protegida, probar sin cookie `taller_session` válida y confirmar `401 Unauthorized` (o `403 Forbidden` con rol no autorizado).
   - Para rutas con `:id`, probar un UUID malformado (`400`) y un UUID inexistente (`404`).
   - Confirmar que ningún `<script>` de frontend importa archivos desde `src/api/`.
