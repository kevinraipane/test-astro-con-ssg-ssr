# Reglas de Negocio, Modelo de Datos (Supabase) y Contratos DTO

Este documento especifica el diseño de la tabla principal de negocio (`public.cursos`), las reglas de negocio para garantizar datos realistas en doble capa (minibackend + PostgreSQL), las políticas RLS y los contratos DTO/HTTP de `/api/cursos`.

> [!NOTE]
> Para la protección del panel `/admin` y las escrituras en `/api/cursos/*`, el proyecto incluye además la tabla mínima `public.usuarios` (con 1 usuario `admin` en el seed y login SSR con cookie `HttpOnly`). Su diseño, esquema SQL y contratos de `/api/auth/*` están documentados en [autenticacion-admin.md](./autenticacion-admin.md).

---

## 1. Modelo de Datos: Tabla `public.cursos`

Para mantener el prototipo enfocado y validar horarios, días y precios de forma realista (sin depender de texto libre que permita datos absurdos), los campos de días y horarios se modelan de forma estructurada:

| Columna | Tipo PostgreSQL | Restricción | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `primary key default gen_random_uuid()` | Identificador único del curso |
| `nombre` | `text` | `not null`, 3 a 80 caracteres (sin espacios vacíos) | Nombre del curso (ej. *"Cerámica Inicial"*) |
| `descripcion` | `text` | `not null default ''`, máx. 300 caracteres | Breve resumen del curso |
| `dias` | `text[]` | `not null`, 1 a 6 días válidos (`Lunes` a `Sábado`), sin duplicados | Días en los que se dicta el curso |
| `hora_inicio` | `time` | `not null`, entre `08:00` y `21:00` | Hora de inicio de la clase |
| `hora_fin` | `time` | `not null`, `> hora_inicio`, hasta `22:00`, duración 60–240 min | Hora de finalización de la clase |
| `precio` | `integer` | `not null`, entre `5000` y `500000` | Precio mensual en ARS (número entero) |
| `cupo_maximo` | `integer` | `not null default 10`, entre `1` y `30` | Cantidad máxima de alumnos por clase |
| `activo` | `boolean` | `not null default true` | Si es `false`, se oculta de la landing `/` pero sigue visible en `/admin` |
| `creado_en` | `timestamptz` | `not null default now()` | Fecha de alta |
| `actualizado_en` | `timestamptz` | `not null default now()` | Última actualización (mantenida por trigger) |

---

## 2. Reglas de Negocio (Validación de Datos Realistas)

Las reglas se aplican en **dos capas** (defensa en profundidad):
1. **En el minibackend (`src/api/validators/curso.validator.ts`)**: devuelve errores claros por campo (`400 Bad Request`) antes de ejecutar la query.
2. **En PostgreSQL (`CHECK` constraints)**: protege la integridad de la base ante cualquier escritura directa.

| Campo | Regla de negocio | Ejemplo válido | Ejemplo rechazado |
| :--- | :--- | :--- | :--- |
| **Nombre** | Obligatorio, entre **3 y 80 caracteres** tras `trim()`. | `"Torno Alfarero"` | `""`, `"AB"`, texto de 120 chars |
| **Descripción** | Opcional, máximo **300 caracteres** tras `trim()`. | `"Incluye materiales y horneadas."` | Texto de 500 chars |
| **Días** | Lista no vacía (1 a 6 días), solo días permitidos (`Lunes`, `Martes`, `Miércoles`, `Jueves`, `Viernes`, `Sábado`) y **sin días repetidos**. *(Domingos cerrado)*. | `["Martes", "Miércoles"]` | `[]`, `["Domingo"]`, `["Martes", "Martes"]`, `["Feriado"]` |
| **Horario (`horaInicio`, `horaFin`)** | Formato estricto `HH:MM` (24 hs). Rango operativo del taller: **08:00 a 22:00**. `horaFin` debe ser posterior a `horaInicio`. | `18:00` a `20:00` | `20:00` a `18:00`, `03:00` a `05:00`, `"a la tarde"` |
| **Duración de clase** | Calculada como `horaFin - horaInicio`: mínimo **60 minutos** (1 h) y máximo **240 minutos** (4 hs). | `10:00` a `12:00` (120 min) | `10:00` a `10:15` (15 min), `09:00` a `18:00` (540 min) |
| **Precio (ARS)** | Número entero (sin decimales), entre **\$5.000** y **\$500.000**. | `45000` | `-1000`, `0`, `150`, `45000.5`, `9999999` |
| **Cupo máximo** | Número entero entre **1 y 30** personas por clase. | `10` | `0`, `-5`, `150` |
| **Estado `activo`** | Booleano estricto (`true` / `false`). | `true` | `"si"` |
| **Actualización parcial (`PATCH`)** | Al menos un campo presente. Si se envía solo `horaInicio` o solo `horaFin`, el servidor combina el valor con el registro actual en BD para volver a validar `horaFin > horaInicio` y la duración (60–240 min). | `{ "precio": 48000 }` | `{}` (body vacío) |

---

## 3. Esquema SQL de Referencia (`supabase/schema.sql`)

```sql
-- 1. Tabla principal: public.cursos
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

  -- Constraints de reglas de negocio realistas
  constraint cursos_nombre_len check (char_length(btrim(nombre)) between 3 and 80),
  constraint cursos_descripcion_len check (char_length(descripcion) <= 300),
  constraint cursos_dias_validos check (
    cardinality(dias) between 1 and 6
    and dias <@ array['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']::text[]
  ),
  constraint cursos_horario_rango check (
    hora_inicio >= time '08:00'
    and hora_fin <= time '22:00'
    and hora_fin > hora_inicio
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

-- 2. Trigger para actualizar actualizado_en automáticamente (SECURITY INVOKER + search_path fijo)
create or replace function public.actualizar_timestamp_cursos()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;

drop trigger if exists trg_cursos_actualizado on public.cursos;
create trigger trg_cursos_actualizado
before update on public.cursos
for each row execute function public.actualizar_timestamp_cursos();

-- 3. Seguridad: RLS + permisos explícitos de lectura
alter table public.cursos enable row level security;

revoke all on public.cursos from anon, authenticated;
grant select on public.cursos to anon, authenticated;

drop policy if exists "Lectura publica de cursos activos" on public.cursos;
create policy "Lectura publica de cursos activos"
on public.cursos
for select
to anon, authenticated
using (activo = true);

-- Nota: No se crean políticas de INSERT/UPDATE/DELETE para anon ni authenticated.
-- Toda escritura se ejecuta únicamente desde el minibackend (src/api/) con clave administrativa.

-- 4. Datos iniciales realistas (seed)
insert into public.cursos (nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo)
values
  (
    'Cerámica Inicial',
    'Modelado a mano, técnicas de pellizco y plancha. Incluye arcilla y horneadas.',
    array['Martes'],
    time '10:00',
    time '12:00',
    45000,
    10,
    true
  ),
  (
    'Torno Alfarero',
    'Introducción y práctica en torno eléctrico con seguimiento personalizado.',
    array['Martes', 'Miércoles'],
    time '18:00',
    time '20:00',
    52000,
    10,
    true
  ),
  (
    'Taller Libre y Esmaltado',
    'Traé tus piezas y trabajá a tu ritmo con asesoramiento en esmaltes y engobes.',
    array['Miércoles'],
    time '16:00',
    time '18:00',
    42000,
    10,
    true
  );
```

---

## 4. DTOs del Minibackend (`src/api/dto/curso.dto.ts`)

Separamos el formato interno de PostgreSQL (`snake_case`) del contrato de la aplicación (`camelCase`) mediante mappers dedicados:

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

/** Fila exacta tal como viene de Supabase (public.cursos) */
export interface CursoRow {
  id: string;
  nombre: string;
  descripcion: string;
  dias: DiaValido[];
  hora_inicio: string; // "HH:MM:SS" en Postgres
  hora_fin: string;    // "HH:MM:SS" en Postgres
  precio: number;
  cupo_maximo: number;
  activo: boolean;
  creado_en: string;
  actualizado_en: string;
}

/** DTO de salida consumido por la landing, /admin y clientes HTTP */
export interface CursoDTO {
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
  activo: boolean;
  actualizadoEn: string;
}

/** DTO de entrada para crear un curso (POST /api/cursos) */
export interface CrearCursoDTO {
  nombre: string;
  descripcion?: string;
  dias: DiaValido[];
  horaInicio: string;     // "HH:MM"
  horaFin: string;        // "HH:MM"
  precio: number;
  cupoMaximo?: number;    // default 10
  activo?: boolean;       // default true
}

/** DTO de entrada para actualizar un curso (PATCH /api/cursos/:id) */
export type ActualizarCursoDTO = Partial<CrearCursoDTO>;
```

---

## 5. Contratos de los Endpoints HTTP (`src/pages/api/cursos/*`)

| Método | Ruta | Auth | Código éxito | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/cursos` | Pública | `200 OK` | Lista cursos activos (`{ data: CursoDTO[], consultadoEn: string }`) |
| `GET` | `/api/cursos?todos=1` | Cookie `HttpOnly` (`admin`) | `200 OK` | Lista todos los cursos (activos e inactivos) para `/admin` |
| `GET` | `/api/cursos/:id` | Pública (activos) / Cookie `admin` (todos) | `200 OK` | Devuelve un curso por UUID |
| `POST` | `/api/cursos` | Cookie `HttpOnly` (`admin`) | `201 Created` | Valida reglas de negocio y crea un curso nuevo |
| `PATCH` | `/api/cursos/:id` | Cookie `HttpOnly` (`admin`) | `200 OK` | Valida reglas de negocio (incluyendo consistencia de horarios) y actualiza el curso |
| `DELETE` | `/api/cursos/:id` | Cookie `HttpOnly` (`admin`) | `200 OK` | Elimina un curso por UUID |

### Formato estándar de respuesta de error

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
- `400 Bad Request`: error de formato JSON, UUID inválido o violación de reglas de negocio (`VALIDATION_ERROR`).
- `401 Unauthorized`: no hay cookie de sesión `taller_session` válida o expiró (`UNAUTHORIZED`).
- `403 Forbidden`: la sesión es válida pero el usuario no tiene `rol === 'admin'` (`FORBIDDEN`).
- `404 Not Found`: no existe un curso con ese `id` (`NOT_FOUND`).
- `500 Internal Server Error`: error inesperado de conexión o configuración (`INTERNAL_ERROR`).
