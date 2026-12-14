# Reglas de Negocio, Modelo de Datos (Supabase) y Contratos DTO

Este documento especifica el diseño de la tabla principal de negocio (`public.cursos`), las reglas de negocio y seguridad de entrada en doble capa (minibackend + PostgreSQL), las políticas RLS, la separación estricta entre entidades de tabla y DTOs, y los contratos HTTP de `/api/cursos` (público) y `/api/admin/cursos` (administrativo).

> [!NOTE]
> Para la protección del panel `/admin` y las operaciones bajo `/api/admin/*`, el proyecto incluye la tabla `public.usuarios` y el servicio de autenticación SSR en `src/api/services/auth.service.ts`. Su diseño, esquema SQL y contratos de `/api/auth/*` están documentados en [autenticacion-admin.md](./autenticacion-admin.md).

---

## 1. Modelo de Datos: Tabla `public.cursos`

Para mantener el prototipo enfocado y validar horarios, días y precios de forma realista (sin depender de texto libre que permita datos absurdos), los campos de días y horarios se modelan de forma estructurada:

| Columna | Tipo PostgreSQL | Restricción | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `primary key default gen_random_uuid()` | Identificador único del curso (gestionado solo por servidor) |
| `nombre` | `text` | `not null`, 3 a 80 caracteres tras `btrim` | Nombre del curso (ej. *"Cerámica Inicial"*) |
| `descripcion` | `text` | `not null default ''`, máx. 300 caracteres | Breve resumen del curso |
| `dias` | `text[]` | `not null`, 1 a 6 días válidos (`Lunes` a `Sábado`), sin duplicados ni `NULL` | Días en los que se dicta el curso |
| `hora_inicio` | `time` | `not null`, entre `08:00` y `21:00`, segundos en `00` | Hora de inicio de la clase |
| `hora_fin` | `time` | `not null`, `> hora_inicio`, hasta `22:00`, segundos en `00`, duración 60–240 min | Hora de finalización de la clase |
| `precio` | `integer` | `not null`, entre `5000` y `500000` | Precio mensual en ARS (número entero) |
| `cupo_maximo` | `integer` | `not null default 10`, entre `1` y `30` | Cantidad máxima de alumnos por clase |
| `activo` | `boolean` | `not null default true` | Si es `false`, se oculta de la landing `/` y de `/api/cursos*`, pero sigue visible en `/admin` |
| `creado_en` | `timestamptz` | `not null default now()` | Fecha de alta (gestionado solo por servidor) |
| `actualizado_en` | `timestamptz` | `not null default now()` | Última actualización mantenida por trigger (gestionado solo por servidor) |

---

## 2. Reglas de Negocio y Seguridad de Entrada (Doble Capa)

Las reglas se aplican en **dos capas** (defensa en profundidad):
1. **En el minibackend (`src/api/validators/curso.validator.ts` y `src/api/security/requestGuard.ts`)**: valida cabeceras, tamaño de payload, allowlist de campos y reglas de dominio antes de ejecutar cualquier query, devolviendo errores claros por campo (`400 Bad Request`).
2. **En PostgreSQL (`CHECK` constraints y función inmutable)**: protege la integridad de la base ante cualquier escritura directa o carrera concurrente.

| Campo / Regla | Regla de negocio y seguridad | Ejemplo válido | Ejemplo rechazado |
| :--- | :--- | :--- | :--- |
| **Parámetro `:id`** | Formato UUID estricto validado **antes** de consultar Supabase. | `"550e8400-e29b-41d4-a716-446655440000"` | `"123"`, `"id.eq.1,activo.eq.false"` |
| **Nombre** | Obligatorio, entre **3 y 80 caracteres** tras `trim()`, sin caracteres de control (`\x00-\x1F`, `\x7F`). | `"Torno Alfarero"` | `""`, `"AB"`, texto de 120 chars, `"Curso\u0000"` |
| **Descripción** | Opcional, máximo **300 caracteres** tras `trim()`, sin caracteres de control (`\x00-\x1F`, `\x7F`). | `"Incluye materiales y horneadas."` | Texto de 500 chars |
| **Días** | Lista no vacía (1 a 6 días), solo días permitidos (`Lunes` a `Sábado`), **sin días repetidos** ni elementos `null`. *(Domingos cerrado)*. | `["Martes", "Miércoles"]` | `[]`, `["Domingo"]`, `["Martes", "Martes"]`, `[null]` |
| **Horario (`horaInicio`, `horaFin`)** | Formato estricto `HH:MM` (24 hs, sin segundos). Rango operativo: **08:00 a 22:00** (`horaInicio <= 21:00`). `horaFin > horaInicio`. | `18:00` a `20:00` | `20:00` a `18:00`, `03:00` a `05:00`, `"10:00:30"` |
| **Duración de clase** | Calculada como `horaFin - horaInicio`: mínimo **60 min** (1 h) y máximo **240 min** (4 hs). | `10:00` a `12:00` (120 min) | `10:00` a `10:15` (15 min), `09:00` a `18:00` (540 min) |
| **Precio (ARS)** | Número entero seguro (`Number.isSafeInteger`), entre **\$5.000** y **\$500.000**. | `45000` | `-1000`, `0`, `150`, `45000.5`, `9999999` |
| **Cupo máximo** | Número entero seguro entre **1 y 30** personas por clase. | `10` | `0`, `-5`, `150` |
| **Estado `activo`** | Booleano estricto (`true` / `false`). | `true` | `"si"`, `1` |
| **Allowlist y Anti-Mass Assignment** | Solo se aceptan las claves definidas en `CrearCursoDTO` / `ActualizarCursoDTO`. Toda clave desconocida (`id`, `creado_en`, `actualizado_en`, `rol`, etc.) o de Prototype Pollution (`__proto__`, `constructor`, `prototype`) se rechaza con `400 VALIDATION_ERROR`. | `{ "precio": 48000 }` | `{ "precio": 48000, "id": "..." }`, `{ "__proto__": {} }` |
| **Actualización parcial (`PATCH`)** | Al menos un campo permitido presente. Si se envía solo `horaInicio` o solo `horaFin`, el servidor combina el valor con el registro actual en BD para revalidar `horaFin > horaInicio` y duración (60–240 min). Si ocurre una violación de `CHECK` por concurrencia (`23514`), se mapea a `400 VALIDATION_ERROR`. | `{ "precio": 48000 }` | `{}` (body vacío) |
| **Límites HTTP** | `Content-Type: application/json` obligatorio en `POST`/`PATCH` (`415`), tamaño máximo de payload **16 KB** (`413`) y `LIMIT` defensivo de 100 filas en listados `GET`. | Body JSON ≤ 16 KB | `text/plain` (`415`), body > 16 KB (`413`) |

---

## 3. Esquema SQL de Referencia (`supabase/schema.sql`)

```sql
-- 1. Funciones utilitarias endurecidas (SECURITY INVOKER + search_path vacío + sin exposición RPC pública)
create or replace function public.actualizar_timestamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.actualizado_en = pg_catalog.now();
  return new;
end;
$$;

revoke execute on function public.actualizar_timestamp() from public, anon, authenticated;

-- Valida en PostgreSQL que el array de días no tenga duplicados ni elementos NULL
-- (el operador <@ por sí solo ignora duplicados en arrays).
create or replace function public.dias_sin_duplicados(p_dias text[])
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select
    p_dias is not null
    and pg_catalog.cardinality(p_dias) = (
      select pg_catalog.count(distinct d)
      from pg_catalog.unnest(p_dias) as d
      where d is not null
    );
$$;

revoke execute on function public.dias_sin_duplicados(text[]) from public, anon, authenticated;

-- 2. Tabla principal: public.cursos
create table if not exists public.cursos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  descripcion text not null default '',
  dias text[] not null,
  hora_inicio time not null,
  hora_fin time not null,
  precio integer not null,
  cupo_maximo integer not null default 10,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),

  -- Constraints de reglas de negocio realistas en doble capa
  constraint cursos_nombre_len check (char_length(btrim(nombre)) between 3 and 80),
  constraint cursos_descripcion_len check (char_length(descripcion) <= 300),
  constraint cursos_dias_validos check (
    cardinality(dias) between 1 and 6
    and dias <@ array['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']::text[]
    and public.dias_sin_duplicados(dias)
  ),
  constraint cursos_horario_rango check (
    hora_inicio >= time '08:00'
    and hora_inicio <= time '21:00'
    and hora_fin <= time '22:00'
    and hora_fin > hora_inicio
  ),
  constraint cursos_horario_sin_segundos check (
    extract(second from hora_inicio) = 0
    and extract(second from hora_fin) = 0
  ),
  constraint cursos_duracion_realista check (
    extract(epoch from (hora_fin - hora_inicio)) between 3600 and 14400
  ),
  constraint cursos_precio_realista check (precio between 5000 and 500000),
  constraint cursos_cupo_realista check (cupo_maximo between 1 and 30)
);

-- Índice parcial para acelerar la lectura SSR de la landing (solo cursos activos)
create index if not exists idx_cursos_activos_creado
  on public.cursos (creado_en asc)
  where activo = true;

-- Trigger de actualización automática de actualizado_en
drop trigger if exists trg_cursos_actualizado on public.cursos;
create trigger trg_cursos_actualizado
before update on public.cursos
for each row execute function public.actualizar_timestamp();

-- 3. Seguridad: RLS + privilegios mínimos explícitos por columna
alter table public.cursos enable row level security;

revoke all on public.cursos from public, anon, authenticated;
-- Se otorgan solo las columnas necesarias para lectura pública, ordenamiento y evaluación RLS
-- (omite actualizado_en y cualquier columna privada futura).
grant select (
  id,
  nombre,
  descripcion,
  dias,
  hora_inicio,
  hora_fin,
  precio,
  cupo_maximo,
  activo,
  creado_en
) on public.cursos to anon, authenticated;

drop policy if exists "Lectura publica de cursos activos" on public.cursos;
create policy "Lectura publica de cursos activos"
on public.cursos
for select
to anon, authenticated
using (activo = true);

-- Nota: No existen políticas de INSERT/UPDATE/DELETE para anon ni authenticated.
-- Toda lectura administrativa y escritura se ejecuta únicamente desde src/api/ con service_role.

-- 4. Datos iniciales realistas (seed idempotente)
insert into public.cursos (nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo)
select v.nombre, v.descripcion, v.dias, v.hora_inicio, v.hora_fin, v.precio, v.cupo_maximo, v.activo
from (
  values
    (
      'Cerámica Inicial',
      'Modelado a mano, técnicas de pellizco y plancha. Incluye arcilla y horneadas.',
      array['Martes']::text[],
      time '10:00',
      time '12:00',
      45000,
      10,
      true
    ),
    (
      'Torno Alfarero',
      'Introducción y práctica en torno eléctrico con seguimiento personalizado.',
      array['Martes', 'Miércoles']::text[],
      time '18:00',
      time '20:00',
      52000,
      10,
      true
    ),
    (
      'Taller Libre y Esmaltado',
      'Traé tus piezas y trabajá a tu ritmo con asesoramiento en esmaltes y engobes.',
      array['Miércoles']::text[],
      time '16:00',
      time '18:00',
      42000,
      10,
      true
    )
) as v(nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo)
where not exists (
  select 1 from public.cursos c where c.nombre = v.nombre
);
```

---

## 4. DTOs y Mappers del Minibackend (`src/api/dto/curso.dto.ts`)

Ningún endpoint ni componente `.astro` recibe ni devuelve filas crudas de PostgreSQL (`CursoPublicoRow` / `CursoAdminRow`). Además, se separan los DTOs de salida por nivel de privilegio (`CursoPublicoDTO` vs. `CursoAdminDTO`), se prohíbe `SELECT *` / `RETURNING *` mediante listas blancas de columnas y se definen **mappers explícitos de entrada** para impedir Mass Assignment:

```ts
export const DIAS_SEMANA_VALIDOS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export type DiaValido = (typeof DIAS_SEMANA_VALIDOS)[number];

/** Proyección explícita de columnas SQL (prohibido usar '*') */
export const CURSO_PUBLICO_COLUMNS =
  'id, nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo' as const;

export const CURSO_ADMIN_COLUMNS =
  'id, nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo, actualizado_en' as const;

/** Fila interna proyectada para lectura pública (NO sale de src/api/) */
export interface CursoPublicoRow {
  id: string;
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  hora_inicio: string; // "HH:MM:SS" en Postgres
  hora_fin: string;    // "HH:MM:SS" en Postgres
  precio: number;
  cupo_maximo: number;
}

/** Fila interna proyectada para lectura/escritura admin (NO sale de src/api/) */
export interface CursoAdminRow extends CursoPublicoRow {
  activo: boolean;
  actualizado_en: string;
}

/** DTO de salida público (landing / y GET /api/cursos*) — sin flags ni timestamps internos */
export interface CursoPublicoDTO {
  id: string;
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  diasTexto: string;      // Ej: "Martes y Miércoles"
  horaInicio: string;     // "HH:MM"
  horaFin: string;        // "HH:MM"
  horarioTexto: string;   // Ej: "18:00 a 20:00 hs"
  duracionMinutos: number;
  precio: number;
  cupoMaximo: number;
}

/** DTO de salida administrativo (/admin y /api/admin/cursos*) */
export interface CursoAdminDTO extends CursoPublicoDTO {
  activo: boolean;
  actualizadoEn: string;
}

/** DTO de entrada validado para crear un curso (POST /api/admin/cursos) */
export interface CrearCursoDTO {
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  horaInicio: string;     // "HH:MM"
  horaFin: string;        // "HH:MM"
  precio: number;
  cupoMaximo: number;     // default 10 asignado en validador
  activo: boolean;        // default true asignado en validador
}

/** DTO de entrada validado para actualizar parcialmente (PATCH /api/admin/cursos/:id) */
export type ActualizarCursoDTO = Partial<CrearCursoDTO>;

/** Payload tipado de escritura hacia Supabase (generado solo por mappers de entrada) */
export interface CursoInsertRow {
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  hora_inicio: string;
  hora_fin: string;
  precio: number;
  cupo_maximo: number;
  activo: boolean;
}

export type CursoUpdateRow = Partial<CursoInsertRow>;
```

Mappers puros obligatorios en `src/api/dto/curso.dto.ts`:
- `mapRowToCursoPublicoDTO(row: CursoPublicoRow): CursoPublicoDTO`
- `mapRowToCursoAdminDTO(row: CursoAdminRow): CursoAdminDTO`
- `mapCrearCursoDtoToInsert(dto: CrearCursoDTO): CursoInsertRow`
- `mapActualizarCursoDtoToUpdate(dto: ActualizarCursoDTO): CursoUpdateRow`

---

## 5. Contratos de los Endpoints HTTP (Separación Público vs. Admin)

Para cumplir **OWASP API5:2023 (BFLA)** y evitar riesgos de *cache poisoning*, se separan estrictamente los namespaces públicos (solo lectura con clave `publishable` + RLS) de los administrativos (siempre detrás de `requireAdminSession` + `Cache-Control: no-store`).

### Endpoints Públicos (`src/pages/api/cursos/*`)

| Método | Ruta | Auth / Cliente | Respuesta éxito | Notas de seguridad |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/cursos` | Pública (`publishable` + RLS) | `200 OK` `{ data: CursoPublicoDTO[], consultadoEn: string }` | `LIMIT 100` defensivo; solo cursos `activo = true` |
| `GET` | `/api/cursos/:id` | Pública (`publishable` + RLS) | `200 OK` `{ data: CursoPublicoDTO }` | Valida UUID (`400`). Si no existe **o está inactivo**, responde exactamente el mismo `404 NOT_FOUND` (sin oráculo de existencia) |

### Endpoints Administrativos (`src/pages/api/admin/cursos/*`)

Todos requieren cookie de sesión válida con `rol === 'admin'` + `session_version` vigente (`requireAdminSession`), validan `Origin`/`Sec-Fetch-Site` en escrituras, emiten `Cache-Control: no-store` y operan con cliente `service_role`.

| Método | Ruta | Body (`application/json`) | Respuesta éxito | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/cursos` | — | `200 OK` `{ data: CursoAdminDTO[], consultadoEn: string }` | Lista todos los cursos (activos y pausados, `LIMIT 100`) |
| `GET` | `/api/admin/cursos/:id` | — | `200 OK` `{ data: CursoAdminDTO }` | Devuelve un curso por UUID para edición en `/admin` |
| `POST` | `/api/admin/cursos` | `CrearCursoDTO` (≤ 16 KB) | `201 Created` `{ data: CursoAdminDTO }` | Valida allowlist + reglas de negocio y crea un curso |
| `PATCH` | `/api/admin/cursos/:id` | `ActualizarCursoDTO` (≤ 16 KB) | `200 OK` `{ data: CursoAdminDTO }` | Valida allowlist + coherencia de horarios y actualiza |
| `DELETE` | `/api/admin/cursos/:id` | — | `200 OK` `{ data: { id: string, eliminado: true } }` | Elimina el curso sin devolver la fila borrada de BD |

### Seguridad de Queries y Formato Estándar de Errores

- **Anti-inyección en consultas:** usar únicamente filtros parametrizados (`.eq('id', id)`). Prohibido interpolar entrada de usuario en `.or()`, `.filter()` ni SQL dinámico.
- **Sanitización de errores SQL:** jamás reenviar `error.message`, `error.details`, `error.hint`, nombres de tablas ni constraints de PostgreSQL al cliente. Los códigos conocidos se mapean internamente (`23514` → `400 VALIDATION_ERROR`, `23505` → `409 CONFLICT`, `22P02` → `400 VALIDATION_ERROR`) y cualquier fallo inesperado devuelve `500 INTERNAL_ERROR` genérico.
- **Política CORS y cabeceras:** Same-Origin estricto (prohibido `Access-Control-Allow-Origin: *`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` y `Content-Security-Policy` restrictiva.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Los datos del curso no cumplen las reglas de negocio.",
    "fields": {
      "precio": "El precio debe ser un entero entre $5.000 y $500.000.",
      "horaFin": "La clase debe durar entre 1 y 4 horas (60 a 240 minutos)."
    }
  }
}
```

Códigos HTTP utilizados:
- `400 Bad Request`: JSON malformado, UUID inválido, propiedades desconocidas o violación de reglas de negocio (`VALIDATION_ERROR`).
- `401 Unauthorized`: no hay cookie de sesión válida, expiró o fue revocada (`UNAUTHORIZED`).
- `403 Forbidden`: sesión válida sin `rol === 'admin'` o petición cross-origin rechazada (`FORBIDDEN`).
- `404 Not Found`: recurso inexistente o inactivo en ruta pública (`NOT_FOUND`).
- `405 Method Not Allowed`: verbo HTTP no permitido en esa ruta (`METHOD_NOT_ALLOWED` + header `Allow`).
- `409 Conflict`: conflicto de integridad/unicidad en BD (`CONFLICT`).
- `413 Payload Too Large`: el cuerpo excede el límite permitido (`PAYLOAD_TOO_LARGE`).
- `415 Unsupported Media Type`: falta `Content-Type: application/json` en `POST`/`PATCH` (`UNSUPPORTED_MEDIA_TYPE`).
- `429 Too Many Requests`: límite de peticiones por IP superado en Cloudflare WAF (`RATE_LIMITED`).
- `500 Internal Server Error`: error inesperado de servidor sin detalles técnicos expuestos (`INTERNAL_ERROR`).
