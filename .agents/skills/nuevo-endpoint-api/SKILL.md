---
name: nuevo-endpoint-api
description: >-
  Use this skill when adding a new query, entity, or HTTP endpoint to the
  server-side minibackend under src/api/ and src/pages/api/ in this project.
  Enforces DTO separation, business-rule validators, per-operation query files,
  thin Astro route handlers, OWASP API security guards, and error-case verification.
---

# Nuevo Endpoint y Consulta en el Minibackend (`src/api/`)

Seguí este procedimiento cada vez que agregues una nueva consulta, operación o recurso al minibackend de este proyecto.

## Referencias del proyecto
- Seguridad OWASP API: [.agents/rules/seguridad-api-owasp.md](../../rules/seguridad-api-owasp.md)
- Reglas de arquitectura: [.agents/rules/arquitectura-minibackend.md](../../rules/arquitectura-minibackend.md)
- Arquitectura general: [docs/arquitectura.md](../../../docs/arquitectura.md)
- Reglas de negocio, BD y DTOs: [docs/reglas-de-negocio-y-bd.md](../../../docs/reglas-de-negocio-y-bd.md)
- Autenticación SSR y `public.usuarios`: [docs/autenticacion-admin.md](../../../docs/autenticacion-admin.md)

## Pasos

1. **Definir o actualizar los DTOs y mappers (`src/api/dto/<entidad>.dto.ts`)**
   - Separar el tipo interno de fila (`*Row` en `snake_case`) de los DTOs de salida por privilegio (`*PublicoDTO` vs. `*AdminDTO` en `camelCase`) y los DTOs de entrada (`Crear*DTO`, `Actualizar*DTO`).
   - Incluir funciones puras de mapeo tanto de **salida** (`mapRowTo*PublicoDTO`, `mapRowTo*AdminDTO`) como de **entrada** (`mapCrear*DtoToInsert`, `mapActualizar*DtoToUpdate`) para impedir Mass Assignment.
   - Nunca incluir columnas internas gestionadas por el servidor (`id`, `creado_en`, `actualizado_en`, `password_hash`, `password_salt`, `session_version`) en DTOs de entrada ni exponer secretos o PII innecesaria en DTOs de salida.

2. **Definir validadores estrictos (`src/api/validators/<entidad>.validator.ts`)**
   - Rechazar propiedades desconocidas (allowlist estricta) y claves de Prototype Pollution (`__proto__`, `constructor`, `prototype`) con `400 VALIDATION_ERROR`.
   - Validar tipos, rangos realistas, formatos estrictos (UUID, `HH:MM`, charset seguro), rechazar caracteres de control (`\x00-\x1F`, `\x7F`) y comprobar consistencia entre campos (`horaFin > horaInicio`, duración).
   - Acumular errores por campo en `Record<string, string>` y lanzar `ApiError` (`400 VALIDATION_ERROR`).
   - Reflejar toda regla de dominio también como `CHECK` constraint o trigger en `supabase/schema.sql` (validación en doble capa real).

3. **Crear el archivo de consulta separado (`src/api/queries/<entidad>/<operacion>.query.ts`)**
   - Un archivo por tipo de operación (`get*.query.ts`, `create*.query.ts`, `update*.query.ts`, `delete*.query.ts`).
   - Proyectar siempre una **lista blanca explícita de columnas** (prohibido `.select('*')` y `RETURNING *`) y aplicar `.limit(...)` defensivo en listados.
   - Usar únicamente filtros parametrizados (`.eq()`, `.in()`); prohibido interpolar entrada de usuario en `.or()` o `.filter()`.
   - Elegir el cliente desde `src/api/config/supabase.ts`:
     - Lectura pública: cliente publishable (respeta RLS y mínimo privilegio).
     - Lectura administrativa o escritura: cliente administrativo (`service_role`).
   - En `PATCH` con reglas entre campos, leer el estado actual y mapear posibles violaciones de `CHECK` por concurrencia (`23514`) a `400 VALIDATION_ERROR`.
   - Mapear errores de PostgreSQL/Supabase a `ApiError` genéricos sin exponer mensajes SQL, tablas ni constraints al cliente.
   - Devolver siempre DTOs mapeados (si una query interna como `getUsuarioByIdentificador` retorna un tipo con hash/salt, solo puede ser consumida por un servicio en `src/api/services/`, nunca por un controlador HTTP).

4. **Exponer el controlador HTTP fino (`src/pages/api/...`)**
   - Elegir el namespace correcto:
     - `/api/<recurso>/*` para lectura pública únicamente.
     - `/api/admin/<recurso>/*` para lectura y escrituras administrativas.
     - `/api/auth/*` para login/logout delegados a `src/api/services/auth.service.ts`.
   - Declarar `export const prerender = false;` al inicio del archivo.
   - Ejecutar `requestGuard` (`src/api/security/requestGuard.ts`):
     - En `POST`/`PATCH`/`DELETE`: validar `Origin`/`Sec-Fetch-Site`, exigir `Content-Type: application/json` (`415`) y validar tamaño máximo del body (`413`).
     - Exportar handler `ALL` para devolver `405 Method Not Allowed` con header `Allow` y JSON uniforme ante métodos no permitidos.
   - En rutas administrativas, ejecutar `requireAdminSession(request, env)` como primera acción y emitir `Cache-Control: no-store`.
   - Responder siempre con envelope JSON uniforme (`{ data: ... }` o `{ error: { code, message, fields? } }`) usando `jsonOk` / `jsonError` de `src/api/errors/apiError.ts`.

5. **Verificar el nuevo endpoint (funcionalidad y seguridad)**
   - Probar el caso exitoso (`200 OK` o `201 Created`) y confirmar el DTO exacto (sin campos internos de tabla ni secretos).
   - Probar payload inválido y payload con **campos extra no permitidos** (`id`, `creado_en`, `rol`, `__proto__`) y confirmar `400 VALIDATION_ERROR`.
   - Probar `Content-Type: text/plain` (`415`), payload > límite (`413`) y método HTTP no permitido (`405`).
   - Si es ruta admin, probar sin cookie (`401`), con sesión revocada tras logout (`401`) y con rol no autorizado (`403`).
   - Para rutas con `:id`, probar UUID malformado (`400`), UUID inexistente (`404`) y —en rutas públicas— UUID de curso inactivo (`404`, nunca `403`).
   - Ejecutar el checklist de `.agents/skills/auditar-seguridad-api/SKILL.md`.
