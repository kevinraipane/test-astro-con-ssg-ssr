---
trigger: always_on
description: Estándares obligatorios de seguridad para APIs (OWASP API Security Top 10), aislamiento estricto de entidades/DTOs, prevención de inyecciones, autenticación resistente a timing attacks, CSRF y privacidad de logs en este repositorio.
---

# Reglas de Seguridad de APIs (OWASP API Security)

Estas reglas son obligatorias en cualquier diseño, implementación o refactorización de endpoints, DTOs, queries, validadores, middleware o UI de este proyecto.

## 1. Cero Exposición de Entidades de Base de Datos (OWASP API3:2023)
- **Prohibido recibir o devolver filas crudas de PostgreSQL (`*Row`) en endpoints HTTP o componentes `.astro`.** Los tipos `*Row` viven exclusivamente en `src/api/queries/` y `src/api/dto/` (y en `src/api/services/` solo para verificación interna).
- **DTOs separados por nivel de privilegio:** nunca reutilizar un mismo DTO de salida para rutas públicas y rutas administrativas si existen campos internos o de estado (por ejemplo: `CursoPublicoDTO` sin `activo`/`actualizadoEn` vs. `CursoAdminDTO`).
- **DTOs mínimos de sesión:** las respuestas HTTP de autenticación nunca devuelven `password_hash`, `password_salt`, ni columnas internas innecesarias (como PK `id` o PII como el DNI/`identificador`).
- **Proyección explícita de columnas SQL:** prohibido usar `SELECT *`, `RETURNING *` o `.select('*')` en Supabase. Declarar siempre constantes con la lista blanca exacta de columnas.
- **Anti-Mass Assignment en entradas (`POST`/`PATCH`):**
  - Nunca pasar el cuerpo del request directamente a `.insert()` o `.update()`, ni usar spread (`...body`) hacia persistencia.
  - Los validadores deben **rechazar con `400 VALIDATION_ERROR` cualquier propiedad desconocida** fuera de la allowlist del DTO, bloquear claves peligrosas (`__proto__`, `constructor`, `prototype`) y construir un objeto nuevo sanitizado mediante mappers de entrada explícitos (`mapCrear*DtoToInsert`, `mapActualizar*DtoToUpdate`).
  - Columnas gestionadas por el servidor (`id`, `creado_en`, `actualizado_en`, `rol`, `session_version`, `intentos_fallidos`, `bloqueado_hasta`) jamás se aceptan desde payloads HTTP.

## 2. Separación de Rutas y Autorización por Función (OWASP API1 & API5:2023)
- **Prohibido mezclar acceso público y administrativo en la misma ruta HTTP** (por ejemplo, nunca usar flags como `?todos=1` ni endpoints duales que alternen entre clave pública y `service_role` según presencia de cookie).
  - Rutas públicas (`/api/cursos`, `/api/cursos/:id`): solo lectura, siempre cliente `publishable` sujeto a RLS, devuelven DTOs públicos.
  - Rutas administrativas (`/api/admin/*`): siempre protegidas al inicio por `requireAdminSession`, siempre `Cache-Control: no-store`, devuelven DTOs administrativos.
- **Sin oráculos de existencia:** si un recurso existe pero está inactivo o fuera del alcance del solicitante en una ruta pública, devolver exactamente el mismo `404 NOT_FOUND` que para un UUID inexistente (nunca `403`).

## 3. Prevención de Inyecciones (SQLi, PostgREST, XSS, Prototype Pollution)
- **SQL y PostgREST Filter Injection:** usar únicamente métodos parametrizados del SDK de Supabase (`.eq()`, `.in()`, `.insert()`, `.update()`, `.delete()`). **Prohibido** interpolar entrada de usuario en `.or(\`...\`)`, `.filter(...)`, `.rpc()` con SQL dinámico o plantillas SQL.
- **Validación estricta previa a BD:**
  - Validar formato UUID en parámetros `:id` antes de invocar cualquier query.
  - Rechazar caracteres de control (`\x00-\x1F`, `\x7F`) en todos los strings de entrada y aplicar `trim()` + longitudes mínimas/máximas exactas.
  - Validar `identificador` de login contra charset seguro (`^[a-zA-Z0-9._@-]+$`, 3–120 chars) y `password` con tope máximo (`128` chars).
- **Anti-XSS en frontend:** prohibido usar `innerHTML`, `outerHTML`, `insertAdjacentHTML` o `set:html` con datos provenientes de la API o base de datos. Renderizar siempre mediante escapado automático de Astro (`{valor}`) o APIs seguras del DOM (`textContent`, `createElement`).

## 4. Autenticación, Criptografía y Defensa contra Abuso (OWASP API2 & API4:2023)
- **Encapsulamiento en servicio:** la verificación de credenciales (`PBKDF2`, estado `activo`, bloqueo por intentos) ocurre únicamente en `src/api/services/auth.service.ts`; `src/pages/api/auth/*` jamás manipula `UsuarioAuthRow`, hashes ni salts.
- **Anti-timing attack y anti-enumeración:**
  - Prohibido comparar hashes o firmas con `===`. Usar comparación en tiempo constante (XOR byte a byte sin retorno temprano para PBKDF2 y `crypto.subtle.verify()` para HMAC).
  - En login, ejecutar una derivación PBKDF2 *dummy* cuando el usuario no exista, esté inactivo o esté bloqueado, respondiendo siempre el mismo `401 UNAUTHORIZED` genérico (`"Credenciales inválidas"`).
- **Protección contra fuerza bruta y DoS:**
  - Limitar intentos fallidos consecutivos en BD (`intentos_fallidos`, `bloqueado_hasta`) desde Fase 1 y complementar con Rate Limiting por IP en Cloudflare WAF (`429 Too Many Requests`).
  - Imponer límites de tamaño de payload HTTP (`16 KB` en endpoints CRUD, `4 KB` en `/api/auth/*` → `413 Payload Too Large`) y `LIMIT` defensivo en listados (`GET`).
- **Sesión revocable y token firmado:**
  - El token HMAC-SHA256 debe incluir y verificar en servidor `exp`, `iat`, `sub`, `rol` y `ver` (`session_version`), sin PII ni `identificador` en el payload.
  - Las rutas administrativas y `POST /api/auth/logout` validan/incrementan `session_version` en BD para garantizar revocación inmediata al cerrar sesión o desactivar un usuario.
  - Cookie: `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age=14400` (4 h), con `Secure` y prefijo `__Host-` obligatorio en HTTPS (producción).

## 5. Protección HTTP, CSRF, Cabeceras y Privacidad de Logs (OWASP API8:2023)
- **CSRF y validación de petición (`requestGuard`):** en toda petición que modifica estado (`POST`, `PATCH`, `DELETE`):
  - Verificar `Origin` / `Sec-Fetch-Site` contra el origen del servidor (además de mantener `security.checkOrigin` activo en Astro 5).
  - Exigir `Content-Type: application/json` cuando se espera body (`415 Unsupported Media Type`).
  - Responder `405 Method Not Allowed` (con header `Allow` y JSON uniforme) ante verbos HTTP no soportados.
- **CORS:** política estricta Same-Origin. Prohibido agregar `Access-Control-Allow-Origin: *` (y jamás combinarlo con `Access-Control-Allow-Credentials: true`).
- **Cabeceras de seguridad (middleware):** emitir `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy` restrictiva y `Cache-Control: no-store` en `/admin`, `/api/auth/*` y `/api/admin/*`.
- **Sanitización de errores y logs:**
  - Nunca reenviar `error.message`, `error.details`, `error.hint`, nombres de tablas ni constraints de PostgreSQL/Supabase al cliente. Mapear códigos conocidos (`23514` → `400`, `23505` → `409`, `22P02` → `400`) a mensajes genéricos y seguros.
  - Dado que Cloudflare Workers tiene `observability` y `traces` activos, **prohibido** loguear contraseñas, headers `Cookie`/`Authorization`, tokens de sesión, `UsuarioAuthRow` o secretos de entorno.
