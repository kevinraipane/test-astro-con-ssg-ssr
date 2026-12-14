-- Esquema endurecido para Taller de Cerámica (SSG + SSR)
-- Funciones utilitarias (SECURITY INVOKER + search_path vacío + sin RPC pública)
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
grant execute on function public.actualizar_timestamp() to service_role;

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
grant execute on function public.dias_sin_duplicados(text[]) to service_role;

-- Tabla principal: public.cursos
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

create index if not exists idx_cursos_activos_creado
  on public.cursos (creado_en asc)
  where activo = true;

drop trigger if exists trg_cursos_actualizado on public.cursos;
create trigger trg_cursos_actualizado
before update on public.cursos
for each row execute function public.actualizar_timestamp();

alter table public.cursos enable row level security;
revoke all on public.cursos from public, anon, authenticated;
grant select (
  id, nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo, creado_en
) on public.cursos to anon, authenticated;

drop policy if exists "Lectura publica de cursos activos" on public.cursos;
create policy "Lectura publica de cursos activos"
on public.cursos
for select
to anon, authenticated
using (activo = true);

-- Tabla de usuarios (solo accesible vía service_role)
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

drop trigger if exists trg_usuarios_actualizado on public.usuarios;
create trigger trg_usuarios_actualizado
before update on public.usuarios
for each row execute function public.actualizar_timestamp();

alter table public.usuarios enable row level security;
revoke all on public.usuarios from public, anon, authenticated;

-- Seed idempotente de cursos iniciales
insert into public.cursos (nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo)
select v.nombre, v.descripcion, v.dias, v.hora_inicio, v.hora_fin, v.precio, v.cupo_maximo, v.activo
from (
  values
    (
      'Cerámica Inicial',
      'Modelado a mano, técnicas de pellizco y plancha. Incluye arcilla y horneadas.',
      array['Martes']::text[], time '10:00', time '12:00', 45000, 10, true
    ),
    (
      'Torno Alfarero',
      'Introducción y práctica en torno eléctrico con seguimiento personalizado.',
      array['Martes', 'Miércoles']::text[], time '18:00', time '20:00', 52000, 10, true
    ),
    (
      'Taller Libre y Esmaltado',
      'Traé tus piezas y trabajá a tu ritmo con asesoramiento en esmaltes y engobes.',
      array['Miércoles']::text[], time '16:00', time '18:00', 42000, 10, true
    )
) as v(nombre, descripcion, dias, hora_inicio, hora_fin, precio, cupo_maximo, activo)
where not exists (
  select 1 from public.cursos c where c.nombre = v.nombre
);
