import type { SupabaseClient } from '@supabase/supabase-js';
import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient, createPublicSupabaseClient } from '../../config/supabase';
import {
  CURSO_ADMIN_COLUMNS,
  CURSO_PUBLICO_COLUMNS,
  mapRowToCursoAdminDTO,
  mapRowToCursoPublicoDTO,
  type CursoAdminDTO,
  type CursoAdminRow,
  type CursoPublicoDTO,
  type CursoPublicoRow,
} from '../../dto/curso.dto';
import { mapPostgresError } from '../../errors/apiError';

const CURSOS_LIST_LIMIT = 100;

interface ListarCursosOptions<TRow, TDto> {
  client: SupabaseClient;
  columns: string;
  soloActivos: boolean;
  mapper: (row: TRow) => TDto;
}

async function listarCursos<TRow, TDto>({
  client,
  columns,
  soloActivos,
  mapper,
}: ListarCursosOptions<TRow, TDto>): Promise<TDto[]> {
  let query = client.from('cursos').select(columns);
  if (soloActivos) {
    query = query.eq('activo', true);
  }

  const { data, error } = await query
    .order('creado_en', { ascending: true })
    .limit(CURSOS_LIST_LIMIT);

  if (error) {
    throw mapPostgresError(error);
  }

  const rows = (data ?? []) as unknown as TRow[];
  return rows.map(mapper);
}

/** Lista los cursos activos para lectura pública (cliente publishable + RLS, máximo 100). */
export async function getCursosPublicos(runtimeEnv?: RuntimeEnvInput): Promise<CursoPublicoDTO[]> {
  return listarCursos<CursoPublicoRow, CursoPublicoDTO>({
    client: createPublicSupabaseClient(runtimeEnv),
    columns: CURSO_PUBLICO_COLUMNS,
    soloActivos: true,
    mapper: mapRowToCursoPublicoDTO,
  });
}

/** Lista todos los cursos (activos y pausados) para el panel administrativo (máximo 100). */
export async function getCursosAdmin(runtimeEnv?: RuntimeEnvInput): Promise<CursoAdminDTO[]> {
  return listarCursos<CursoAdminRow, CursoAdminDTO>({
    client: createAdminSupabaseClient(runtimeEnv),
    columns: CURSO_ADMIN_COLUMNS,
    soloActivos: false,
    mapper: mapRowToCursoAdminDTO,
  });
}
