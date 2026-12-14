# Autenticación del Panel Admin (SSR + Cookie `HttpOnly` + `public.usuarios`)

Este documento detalla el sistema de autenticación liviano para proteger `/admin` y las operaciones administrativas de `/api/cursos/*` desde el día 1, dejando la base lista para incorporar alumnos en Fase 2 (DNI + PIN) sin cambiar la arquitectura ni el esquema principal.

---

## 1. Decisiones de Diseño

1. **Columna `rol` en lugar de un usuario hardcodeado ("user 0"):**
   - Todos los usuarios usan `id uuid` estándar y `rol text not null check (rol in ('admin', 'alumno'))`.
   - Permite sumar futuras administradoras/docentes sin tocar código y habilita autorización por rol desde el servidor.
2. **Una sola tabla `public.usuarios`:**
   - Centraliza identidad y credenciales en una tabla mínima válida tanto para el `admin` hoy como para alumnos (DNI + PIN) en Fase 2.
   - En esta Fase 1 solo se carga **1 usuario `admin`** en el seed; no se implementa registro ni flujo de alumnos.
3. **Hashing nativo con Web Crypto API (`crypto.subtle`):**
   - Las contraseñas se almacenan hasheadas con **PBKDF2-SHA256** + `password_salt` aleatorio único por usuario.
   - Cero dependencias externas (`bcryptjs` no se usa porque es lento en CPU dentro de Cloudflare Workers).
4. **Sesión SSR con Cookie `HttpOnly` firmada (HMAC-SHA256):**
   - Al iniciar sesión en `POST /api/auth/login`, el servidor emite una cookie `taller_session` firmada con `SESSION_SECRET` (`crypto.subtle`).
   - El navegador envía la cookie automáticamente en cada petición same-origin: JavaScript en el cliente **nunca** lee la sesión ni guarda secretos en `sessionStorage`/`localStorage`.
5. **RLS completamente cerrado en `public.usuarios`:**
   - `RLS` habilitado **sin ninguna policy** para `anon` ni `authenticated` y permisos revocados (`REVOKE ALL`).
   - Ningún cliente público puede leer hashes ni usuarios; solo el minibackend (`src/api/`) consulta esta tabla desde el servidor usando `SUPABASE_SERVICE_ROLE_KEY`.

---

## 2. Esquema SQL: Tabla `public.usuarios`

```sql
-- Tabla de usuarios (Fase 1: solo 1 admin en seed; lista para alumnos en Fase 2)
create table if not exists public.usuarios (
  id uuid primary key default gen_random_uuid(),
  identificador text not null unique,
  nombre text not null,
  rol text not null,
  password_hash text not null,
  password_salt text not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),

  constraint usuarios_identificador_len check (char_length(btrim(identificador)) between 3 and 120),
  constraint usuarios_nombre_len check (char_length(btrim(nombre)) between 2 and 80),
  constraint usuarios_rol_valido check (rol in ('admin', 'alumno'))
);

-- Trigger de actualización automática (reutiliza función SECURITY INVOKER con search_path fijo)
drop trigger if exists trg_usuarios_actualizado on public.usuarios;
create trigger trg_usuarios_actualizado
before update on public.usuarios
for each row execute function public.actualizar_timestamp_cursos();

-- Seguridad estricta: RLS activado + 0 políticas públicas
alter table public.usuarios enable row level security;
revoke all on public.usuarios from anon, authenticated;
```

> [!IMPORTANT]
> **Generación del usuario `admin` inicial (seed):**
> Nunca se guarda la contraseña en texto plano en SQL ni en Git. Al crear el esquema en Supabase se inserta 1 usuario `admin` (ej. `identificador = 'admin'`) con `password_salt` aleatorio y `password_hash` calculado con **PBKDF2-SHA256** (`100.000` iteraciones, compatible con Cloudflare Workers Web Crypto API).

---

## 3. Flujo de Login, Sesión SSR y Logout

```mermaid
sequenceDiagram
    actor Admin as Admin (Navegador)
    participant Page as /admin (SSR)
    participant LoginAPI as POST /api/auth/login
    participant Query as src/api/queries/auth/getUsuarioByIdentificador.query.ts
    participant DB as Supabase (public.usuarios)

    Admin->>Page: GET /admin (sin cookie)
    Page->>Page: getSessionFromRequest() -> null
    Page-->>Admin: HTML SSR con formulario de Login (no renderiza el panel)

    Admin->>LoginAPI: POST /api/auth/login { identificador, password }
    LoginAPI->>Query: getUsuarioByIdentificador(env, identificador)
    Query->>DB: SELECT ... FROM public.usuarios WHERE identificador = $1
    DB-->>Query: UsuarioRow (con password_hash y password_salt)
    LoginAPI->>LoginAPI: Verifica activo=true y PBKDF2(password, salt) === hash
    alt Credenciales inválidas o usuario inactivo
        LoginAPI-->>Admin: 401 Unauthorized ("Credenciales inválidas")
    else Credenciales válidas
        LoginAPI->>LoginAPI: Firma token HMAC-SHA256 con SESSION_SECRET
        LoginAPI-->>Admin: 200 OK + Set-Cookie: taller_session=...; HttpOnly; SameSite=Lax; Path=/
    end

    Admin->>Page: Recarga /admin (con cookie HttpOnly)
    Page->>Page: getSessionFromRequest() -> { id, identificador, nombre, rol: 'admin' }
    Page-->>Admin: HTML SSR con el Panel de Gestión de Cursos
```

### Parámetros de la Cookie `taller_session`
- `HttpOnly`: obligatorio (bloquea lectura desde JS en el navegador).
- `SameSite=Lax`: evita envío involuntario desde sitios externos.
- `Path=/`: válida para `/admin` y `/api/*`.
- `Max-Age=28800`: expira tras 8 horas.
- `Secure`: se activa automáticamente cuando la petición es HTTPS (producción en Cloudflare) y se omite solo en `http://localhost` para probar con `npm run preview`.

---

## 4. Módulos en el Minibackend (`src/api/`) y Endpoints

| Archivo | Responsabilidad |
| :--- | :--- |
| `src/api/dto/usuario.dto.ts` | `UsuarioRow`, `UsuarioSesionDTO` (sin hash ni salt) y `LoginDTO` |
| `src/api/validators/auth.validator.ts` | Valida que `identificador` y `password` sean strings válidos no vacíos |
| `src/api/security/crypto.ts` | `hashPassword`, `verifyPassword` (PBKDF2-SHA256) y `signSessionToken` / `verifySessionToken` (HMAC-SHA256) vía `crypto.subtle` |
| `src/api/security/session.ts` | Helpers de cookie `taller_session`, `getSessionFromRequest(request, env)` y `requireAdminSession(request, env)` |
| `src/api/queries/auth/getUsuarioByIdentificador.query.ts` | Consulta a `public.usuarios` por `identificador` usando cliente administrativo |
| `src/pages/api/auth/login.ts` | `POST /api/auth/login` (`prerender = false`) — valida credenciales y emite cookie `HttpOnly` |
| `src/pages/api/auth/logout.ts` | `POST /api/auth/logout` (`prerender = false`) — borra la cookie (`Max-Age=0`) |

### Contratos HTTP de Autenticación

| Método | Ruta | Body / Cookie | Respuesta éxito | Errores posibles |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | `{ "identificador": "admin", "password": "..." }` | `200 OK` + `Set-Cookie: taller_session=...` + `{ data: UsuarioSesionDTO }` | `400` (campos faltantes), `401` (credenciales inválidas o inactivo) |
| `POST` | `/api/auth/logout` | Cookie `taller_session` | `200 OK` + `Set-Cookie: taller_session=; Max-Age=0` | — |

---

## 5. Escalado directo a Fase 2 (Alumnos con DNI + PIN)

Cuando el proyecto pase a Fase 2 (gestión de turnos), esta misma base sirve sin reescribir nada:
- Se cargan alumnos en `public.usuarios` con `rol = 'alumno'`, `identificador = '<DNI>'` y su PIN de 4 dígitos hasheado con la misma función `PBKDF2-SHA256`.
- Se pueden agregar columnas opcionales `intentos_fallidos` y `bloqueado_hasta` para bloquear fuerza bruta sobre PINs de 4 dígitos.
- Se agrega `requireAlumnoSession` en `src/api/security/session.ts` y rutas privadas `/mis-turnos` + `/api/turnos/*`.
