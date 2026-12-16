# Taller de Cerámica — Prototipo SSG + SSR con Astro, Minibackend `/api` y Supabase

Prototipo práctico construido con **Astro 5**, **CSS puro**, **Supabase (PostgreSQL)** y **Cloudflare Workers** para demostrar cómo conviven **SSG (Static Site Generation)** y **SSR (Server-Side Rendering)** en un mismo repositorio, con un minibackend estrictamente aislado en servidor (`src/api/`) y endurecido bajo **OWASP API Security Top 10**.

---

## Arquitectura SSG + SSR y Endpoints

| Capa / Ruta | Modo | Propósito |
| :--- | :---: | :--- |
| `/` (`src/pages/index.astro`) | **SSG** | Landing estática precompilada en `npm run build` con badge de fecha/hora de build congelado. |
| `CursosDinamicos.astro` (`server:defer`) | **SSR (Server Island)** | Consulta cursos activos (`CursoPublicoDTO`) en cada visita y muestra el timestamp SSR vivo. |
| `/admin` (`src/pages/admin.astro`) | **SSR** | Gate de login y panel CRUD protegido (`Cache-Control: no-store`, DOM construido sin `innerHTML`). |
| `/api/cursos` y `/api/cursos/:id` | **SSR / API** | Solo lectura pública con clave `publishable` + RLS y `CursoPublicoDTO` (`404` uniforme si está inactivo). |
| `/api/admin/cursos` y `/api/admin/cursos/:id` | **SSR / API** | CRUD administrativo (`requireAdminSession`, `Cache-Control: no-store`, `CursoAdminDTO`). |
| `/api/auth/login` y `/api/auth/logout` | **SSR / API** | Autenticación PBKDF2-SHA256 + sesión revocable HMAC-SHA256 vía cookie `HttpOnly; SameSite=Strict`. |
| `src/api/*` | **Solo servidor** | Clientes Supabase, DTOs, validadores, queries con proyección explícita, `auth.service` y `requestGuard`. |

---

## Requisitos Previos

- **Node.js 20+** y **npm**
- Proyecto en **Supabase** (PostgreSQL)
- Cuenta de **Cloudflare Workers** *(solo para despliegue; en local `npm run preview` usa `wrangler dev`)*

---

## Puesta en Marcha Local

### 1. Instalar dependencias

```bash
npm install
```

### 2. Configurar variables de entorno (solo servidor)

Copiá `.env.example` a `.env` y completá las credenciales (ninguna lleva prefijo `PUBLIC_`):

```bash
cp .env.example .env
```

```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable_o_anon_key>
SUPABASE_SERVICE_ROLE_KEY=<service_role_o_secret_key>
SESSION_SECRET=<secreto_aleatorio_min_32_caracteres>
```

> Para `npm run preview` (`wrangler dev`), Wrangler lee automáticamente `.env` (o `.dev.vars` si preferís separarlo). En producción configurá estos valores como **Cloudflare Workers Secrets** (`npx wrangler secret put <NOMBRE>`).

### 3. Crear esquema y usuario administrador en Supabase

1. Ejecutá [`supabase/schema.sql`](supabase/schema.sql) en el SQL Editor de tu proyecto Supabase para crear `public.cursos`, `public.usuarios`, restricciones `CHECK`, funciones endurecidas y políticas RLS.
2. Generá el salt y hash PBKDF2-SHA256 (100 000 iteraciones, contraseña mínima de 14 caracteres) con:

```bash
node scripts/hash-password.mjs "TuClaveSeguraDe14+Chars!"
```

3. Insertá el usuario `admin` en `public.usuarios` usando el `salt` y `hash` generados.

---

## Scripts Disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo de Astro (en dev todo se renderiza bajo demanda; **no** valida SSG). |
| `npm run build` | Compila la landing estática (`/`) y el worker SSR (`dist/_worker.js`). |
| `npm run preview` | Levanta el build de producción en local mediante `wrangler dev`. |
| `npm run check` | Verificación de tipos TypeScript y templates Astro (`astro check`). |
| `npm test` | Ejecuta la suite de tests unitarios con `node --test` (validadores, anti-Mass Assignment y criptografía). |

---

## Cómo Verificar SSG vs. SSR en Producción Local

1. Compilá y levantá el preview de producción:
   ```bash
   npm run build
   npm run preview
   ```
2. Abrí `/` y recargá varias veces (`F5`):
   - El **badge SSG** mantiene fija la fecha/hora de compilación.
   - El **badge SSR** dentro de la grilla de cursos cambia en cada recarga y DevTools (Network) muestra el sub-request del Server Island.
3. Iniciá sesión en `/admin`, modificá o pausá un curso y volvé a recargar `/` sin recompilar: los cambios aparecen al instante.

---

## Controles de Seguridad (OWASP API Top 10)

- **Aislamiento y DTOs:** cero exposición de filas crudas (`*Row`), prohibido `SELECT *`, DTOs separados (`CursoPublicoDTO` vs. `CursoAdminDTO`) y rechazo `400` de propiedades desconocidas o claves peligrosas (`__proto__`, `constructor`, `prototype`).
- **Autenticación y sesiones:** verificación PBKDF2 en tiempo constante con hash *dummy* anti-enumeración, bloqueo tras 5 intentos fallidos, cookie `HttpOnly; SameSite=Strict` (`__Host-` + `Secure` en HTTPS) y revocación inmediata en logout mediante `session_version`.
- **Protección HTTP y anti-XSS:** middleware con `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y `Cache-Control: no-store` en rutas sensibles; validación `Origin`/`Sec-Fetch-Site`, `415`, `413`, `405` JSON y renderizado DOM únicamente con `textContent`/`createElement`.

---

## Documentación Técnica

- [Arquitectura SSG + SSR y Minibackend](docs/arquitectura.md)
- [Reglas de Negocio y Modelo de Base de Datos](docs/reglas-de-negocio-y-bd.md)
- [Autenticación Administrativa y Sesiones](docs/autenticacion-admin.md)
- [Plan de Implementación por Tasks](docs/plan-implementacion.md)
