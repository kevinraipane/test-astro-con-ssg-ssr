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
import { ApiError, mapPostgresError } from '../../errors/apiError';
import { validarUuidCurso } from '../../validators/curso.validator';

interface ObtenerCursoPorIdOptions<TRow, TDto> {
  id: string;
  client: SupabaseClient;
  columns: string;
  soloActivos: boolean;
  mapper: (row: TRow) => TDto;
}

async function obtenerCursoPorId<TRow, TDto>({
  id,
  client,
  columns,
  soloActivos,
  mapper,
}: ObtenerCursoPorIdOptions<TRow, TDto>): Promise<TDto> {
  const validId = validarUuidCurso(id);

  let query = client.from('cursos').select(columns).eq('id', validId);
  if (soloActivos) {
    query = query.eq('activo', true);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw mapPostgresError(error);
  }
  if (!data) {
    throw new ApiError(404, 'NOT_FOUND', 'Curso no encontrado.');
  }

  return mapper(data as unknown as TRow);
}

/** Obtiene un curso activo por UUID para lectura pública; devuelve 404 si no existe o está inactivo. */
export async function getCursoPublicoById(
  id: string,
  runtimeEnv?: RuntimeEnvInput
): Promise<CursoPublicoDTO> {
  return obtenerCursoPorId<CursoPublicoRow, CursoPublicoDTO>({
    id,
    client: createPublicSupabaseClient(runtimeEnv),
    columns: CURSO_PUBLICO_COLUMNS,
    soloActivos: true,
    mapper: mapRowToCursoPublicoDTO,
  });
}

/** Obtiene cualquier curso (activo o pausado) por UUID para edición en /admin. */
export async function getCursoAdminById(
  id: string,
  runtimeEnv?: RuntimeEnvInput
): Promise<CursoAdminDTO> {
  return obtenerCursoPorId<CursoAdminRow, CursoAdminDTO>({
    id,
    client: createAdminSupabaseClient(runtimeEnv),
    columns: CURSO_ADMIN_COLUMNS,
    soloActivos: false,
    mapper: mapRowToCursoAdminDTO,
  });
}
