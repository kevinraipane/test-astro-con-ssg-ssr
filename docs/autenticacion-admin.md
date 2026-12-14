# Autenticación del Panel Admin (SSR + Cookie `HttpOnly` Revocable + `public.usuarios`)

Este documento detalla el sistema de autenticación endurecido bajo **OWASP API2:2023** y **OWASP API4:2023** para proteger `/admin` y las rutas `/api/admin/*` desde el día 1, dejando la base lista para incorporar alumnos en Fase 2 (DNI + PIN) sin cambiar la arquitectura ni exponer PII o credenciales.

---

## 1. Decisiones de Diseño y Seguridad

1. **Columna `rol` en lugar de un usuario hardcodeado:**
   - Todos los usuarios usan `id uuid` estándar y `rol text not null check (rol in ('admin', 'alumno'))`.
   - Permite sumar administradoras/docentes sin tocar código y habilita autorización por rol en servidor.
2. **Aislamiento total de `UsuarioAuthRow` en `src/api/services/auth.service.ts`:**
   - Los controladores HTTP (`src/pages/api/auth/*`) **nunca** reciben `UsuarioAuthRow`, `password_hash` ni `password_salt`.
   - Toda la lógica criptográfica, verificación de `activo` y control de intentos fallidos se encapsula en `src/api/services/auth.service.ts`.
3. **Hashing nativo con Web Crypto API (`crypto.subtle`) y comparación en tiempo constante:**
   - Contraseñas hasheadas con **PBKDF2-SHA256** (`100.000` iteraciones — tope soportado por Cloudflare Workers Web Crypto API) + `password_salt` aleatorio de 16 bytes único por usuario.
   - **Anti-timing attack y anti-enumeración:** prohibido usar `===` para comparar hashes o firmas. Se usa comparación byte a byte en tiempo constante para PBKDF2 y `crypto.subtle.verify()` nativo para HMAC. Si el usuario no existe, está inactivo o está bloqueado, se ejecuta una derivación PBKDF2 *dummy* antes de devolver el mismo `401` genérico (`"Credenciales inválidas"`).
4. **Defensa contra fuerza bruta y DoS desde Fase 1:**
   - La tabla `public.usuarios` incluye `intentos_fallidos` y `bloqueado_hasta` desde el inicio (tras 5 intentos fallidos consecutivos se bloquea la cuenta durante 15 minutos, respondiendo igualmente `401` tras hash *dummy* para evitar enumeración).
   - Se impone tope de **128 caracteres** a `password` y **4 KB** al body de `/api/auth/login` para evitar ataques de DoS de CPU sobre PBKDF2 en Cloudflare Workers.
   - En producción (Cloudflare) se complementa con una regla de **Rate Limiting por IP** en WAF (`429 Too Many Requests`).
5. **Sesión SSR con Cookie `HttpOnly`, `SameSite=Strict` y Revocación Real (`session_version`):**
   - El token firmado con **HMAC-SHA256** (`SESSION_SECRET`) lleva el payload mínimo **sin PII** (`{ sub, rol, ver, iat, exp }`): no guarda `identificador` (futuro DNI) ni `nombre` en la cookie firmada (que no está cifrada).
   - Al ejecutar `POST /api/auth/logout` o desactivar un usuario (`activo = false`), se incrementa `session_version` en BD: cualquier cookie previa queda revocada al instante en el servidor.
6. **RLS completamente cerrado en `public.usuarios`:**
   - `RLS` habilitado **sin ninguna policy** para `anon` ni `authenticated` y permisos revocados (`revoke all ... from public, anon, authenticated`).
   - Solo el minibackend (`src/api/`) accede a esta tabla desde servidor usando `SUPABASE_SERVICE_ROLE_KEY`.

---

## 2. Esquema SQL: Tabla `public.usuarios`

```sql
-- Tabla de usuarios (Fase 1: 1 admin en seed; lista para alumnos en Fase 2)
create table if not exists public.usuarios (
  id uuid primary key default gen_random_uuid(),
  identificador text not null unique,
  nombre text not null,
  rol text not null,
  password_hash text not null,
  password_salt text not null,
  activo boolean not null default true,
  session_version integer not null default 1,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta timestamptz null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),

  constraint usuarios_identificador_len check (char_length(btrim(identificador)) between 3 and 120),
  constraint usuarios_nombre_len check (char_length(btrim(nombre)) between 2 and 80),
  constraint usuarios_rol_valido check (rol in ('admin', 'alumno')),
  constraint usuarios_session_version_pos check (session_version >= 1),
  constraint usuarios_intentos_no_neg check (intentos_fallidos >= 0)
);

-- Trigger de actualización automática (reutiliza función genérica SECURITY INVOKER con search_path vacío)
drop trigger if exists trg_usuarios_actualizado on public.usuarios;
create trigger trg_usuarios_actualizado
before update on public.usuarios
for each row execute function public.actualizar_timestamp();

-- Seguridad estricta: RLS activado + 0 políticas públicas + revocación incluyendo rol PUBLIC
alter table public.usuarios enable row level security;
revoke all on public.usuarios from public, anon, authenticated;
```

> [!IMPORTANT]
> **Política de credenciales para el usuario `admin` inicial (seed):**
> - Nunca guardar contraseñas en texto plano en SQL, `.env.example` ni en Git.
> - Generar `password_salt` y `password_hash` con `scripts/hash-password.mjs` usando una contraseña robusta de **al menos 14 caracteres de alta entropía** (prohibido usar claves triviales como `admin123`) y, en entornos productivos, preferir un identificador no trivial.

---

## 3. Flujo de Login, Sesión SSR y Logout Revocable

```mermaid
sequenceDiagram
    actor Admin as Admin (Navegador)
    participant Page as /admin (SSR)
    participant LoginAPI as POST /api/auth/login
    participant AuthSvc as src/api/services/auth.service.ts
    participant DB as Supabase (public.usuarios)

    Admin->>Page: GET /admin (sin cookie)
    Page->>Page: getSessionFromRequest() -> null
    Page-->>Admin: HTML SSR con formulario de Login + Cache-Control: no-store

    Admin->>LoginAPI: POST /api/auth/login (JSON <= 4KB, Origin verificado)
    LoginAPI->>LoginAPI: requestGuard + auth.validator (allowlist, charset, len)
    LoginAPI->>AuthSvc: autenticarUsuario(env, loginDto)
    AuthSvc->>DB: SELECT columnas explícitas WHERE identificador = $1
    alt Usuario inexistente, inactivo o bloqueado
        AuthSvc->>AuthSvc: PBKDF2 dummy (anti-timing)
        AuthSvc-->>LoginAPI: ApiError 401 ("Credenciales inválidas")
    else Usuario habilitado
        AuthSvc->>AuthSvc: verifyPassword() en tiempo constante (XOR)
        alt Password incorrecto
            AuthSvc->>DB: UPDATE intentos_fallidos (+ bloqueado_hasta si >= 5)
            AuthSvc-->>LoginAPI: ApiError 401 ("Credenciales inválidas")
        else Password válido
            AuthSvc->>DB: Reset intentos_fallidos = 0 (si > 0)
            AuthSvc->>AuthSvc: signSessionToken({ sub, rol, ver, iat, exp })
            AuthSvc-->>LoginAPI: { token, sesionPublica: { nombre, rol } }
            LoginAPI-->>Admin: 200 OK + Set-Cookie + Cache-Control: no-store + { data: { nombre, rol } }
        end
    end

    Admin->>Page: GET /admin (con cookie HttpOnly)
    Page->>Page: getSessionFromRequest() verifica HMAC + exp + activo + session_version
    Page-->>Admin: HTML SSR con el Panel de Gestión de Cursos + Cache-Control: no-store
```

### Especificación del Token y de la Cookie de Sesión

* **Formato del token firmado:** `v1.<base64url(payload)>.<base64url(firmaHmac)>`
* **Payload mínimo (sin PII ni `identificador`):**
  ```json
  {
    "sub": "<uuid-del-usuario>",
    "rol": "admin",
    "ver": 1,
    "iat": 1765720000,
    "exp": 1765734400
  }
  ```
* **Verificación obligatoria en servidor (`getSessionFromRequest` / `requireAdminSession`):**
  1. Verifica prefijo `v1` y firma HMAC-SHA256 con `crypto.subtle.verify()` (tiempo constante).
  2. Verifica `exp > ahora` e `iat <= ahora + 60s` (no depende solo de `Max-Age` del navegador).
  3. Consulta `getUsuarioSesionById.query.ts` (proyecta únicamente `id, nombre, rol, activo, session_version`, **nunca** `password_hash`/`password_salt`) y comprueba `activo === true` y `session_version === payload.ver`.
  4. `requireAdminSession` verifica además `rol === 'admin'` (devuelve `401` si no hay sesión/fue revocada y `403` si el rol no es `admin`).

* **Parámetros de la Cookie:**
  - **Nombre:** `__Host-taller_session` en HTTPS (producción en Cloudflare, impide *cookie tossing* desde subdominios) y `taller_session` únicamente en desarrollo local HTTP (`localhost` / `127.0.0.1`).
  - `HttpOnly`: obligatorio (bloquea acceso desde JavaScript del navegador).
  - `SameSite=Strict`: protección reforzada contra CSRF para el panel `/admin` y `/api/admin/*`.
  - `Path=/`: válido para `/admin`, `/api/auth/*` y `/api/admin/*` (requisito del prefijo `__Host-`).
  - `Max-Age=14400`: expira tras **4 horas** (coincide con `exp` dentro del token firmado).
  - `Secure`: obligatorio en producción HTTPS; solo se omite cuando el host de la petición es estrictamente `localhost` o `127.0.0.1` en HTTP local.

---

## 4. Módulos en el Minibackend (`src/api/`) y Endpoints

| Archivo | Responsabilidad |
| :--- | :--- |
| `src/api/dto/usuario.dto.ts` | Columnas explícitas (`USUARIO_AUTH_COLUMNS`, `USUARIO_SESION_COLUMNS`), `UsuarioAuthRow` (interno), `UsuarioSesionInterna`, `UsuarioSesionPublicaDTO` (`{ nombre, rol }`) y `LoginDTO` |
| `src/api/validators/auth.validator.ts` | Rechaza claves desconocidas/Prototype Pollution; valida `identificador` (`3..120`, `^[a-zA-Z0-9._@-]+$`) y `password` (`1..128`, sin caracteres de control) |
| `src/api/security/crypto.ts` | `hashPassword`, `verifyPassword` (PBKDF2-SHA256 + comparación XOR en tiempo constante), `runDummyPasswordCheck` y `signSessionToken` / `verifySessionToken` (HMAC-SHA256 vía `crypto.subtle`) |
| `src/api/security/requestGuard.ts` | Validación CSRF (`Origin`/`Sec-Fetch-Site`), `Content-Type: application/json` (`415`), límite de tamaño de payload (`413`) y helper `methodNotAllowed` (`405`) |
| `src/api/security/session.ts` | Helpers de cookie (`__Host-taller_session` / `taller_session`), `getSessionFromRequest(request, env)` y `requireAdminSession(request, env)` (valida firma + `exp` + BD `activo` + `session_version`) |
| `src/api/queries/auth/getUsuarioByIdentificador.query.ts` | `SELECT` explícito por `identificador` (solo consumido por `auth.service.ts`) |
| `src/api/queries/auth/getUsuarioSesionById.query.ts` | `SELECT id, nombre, rol, activo, session_version` (sin hashes) para validar vigencia de sesión |
| `src/api/queries/auth/updateEstadoLoginUsuario.query.ts` | Actualiza `intentos_fallidos` / `bloqueado_hasta` o incrementa `session_version` en logout |
| `src/api/services/auth.service.ts` | `autenticarUsuario(env, loginDto)` y `revocarSesionUsuario(env, userId)` — aísla completamente `UsuarioAuthRow`, hashes y lockout |
| `src/pages/api/auth/login.ts` | `POST /api/auth/login` (`prerender = false`) — controlador fino con `requestGuard` + `auth.service` + `Cache-Control: no-store` |
| `src/pages/api/auth/logout.ts` | `POST /api/auth/logout` (`prerender = false`) — valida `Origin`, revoca `session_version` en BD y borra cookie (`Max-Age=0`) + `Cache-Control: no-store` |

### Contratos HTTP de Autenticación

| Método | Ruta | Requisitos HTTP | Respuesta éxito | Errores posibles |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Same-Origin (`Origin`/`Sec-Fetch-Site`), `Content-Type: application/json`, body ≤ 4 KB (`{ "identificador": "...", "password": "..." }`) | `200 OK` + `Set-Cookie` + `Cache-Control: no-store` + `{ data: { nombre, rol } }` | `400` (payload/campos inválidos o extra), `401` (`"Credenciales inválidas"`), `403` (cross-origin), `405`, `413`, `415`, `429` (WAF) |
| `POST` | `/api/auth/logout` | Same-Origin (`Origin`/`Sec-Fetch-Site`), Cookie de sesión | `200 OK` + `Set-Cookie: ...; Max-Age=0` + `Cache-Control: no-store` + `{ data: { cerrado: true } }` | `403` (cross-origin), `405` |

> [!CAUTION]
> **Privacidad en logs y trazas (`wrangler.jsonc`):**
> Cloudflare Workers tiene `observability` y `traces` activos. Está estrictamente prohibido registrar en `console.log` / errores el body de `/api/auth/login`, contraseñas, headers `Cookie`/`Authorization`, tokens de sesión, `UsuarioAuthRow` o secretos de entorno.

---

## 5. Escalado directo a Fase 2 (Alumnos con DNI + PIN)

Cuando el proyecto pase a Fase 2 (gestión de turnos), esta base ya cuenta con las defensas críticas activas:
- Se cargan alumnos en `public.usuarios` con `rol = 'alumno'`, `identificador = '<DNI>'` y su PIN hasheado con `PBKDF2-SHA256`.
- El bloqueo por intentos (`intentos_fallidos` / `bloqueado_hasta`), la prevención de enumeración por timing y la ausencia de DNI dentro de la cookie ya están operativos desde Fase 1 (imprescindible para PINs de 4 dígitos de solo 10.000 combinaciones).
- Se agrega `requireAlumnoSession` en `src/api/security/session.ts` y namespaces separados `/mis-turnos` + `/api/alumno/turnos/*`.
