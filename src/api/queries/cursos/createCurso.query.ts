import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient } from '../../config/supabase';
import {
  CURSO_ADMIN_COLUMNS,
  mapCrearCursoDtoToInsert,
  mapRowToCursoAdminDTO,
  type CrearCursoDTO,
  type CursoAdminDTO,
  type CursoAdminRow,
} from '../../dto/curso.dto';
import { ApiError, mapPostgresError } from '../../errors/apiError';

/** Crea un nuevo curso usando mapper explícito de entrada y retorna el DTO administrativo. */
export async function createCurso(
  dto: CrearCursoDTO,
  runtimeEnv?: RuntimeEnvInput
): Promise<CursoAdminDTO> {
  const client = createAdminSupabaseClient(runtimeEnv);
  const insertRow = mapCrearCursoDtoToInsert(dto);

  const { data, error } = await client
    .from('cursos')
    .insert(insertRow)
    .select(CURSO_ADMIN_COLUMNS)
    .single();

  if (error) {
    throw mapPostgresError(error);
  }
  if (!data) {
    throw new ApiError(500, 'INTERNAL_ERROR', 'No se pudo obtener el curso creado.');
  }

  return mapRowToCursoAdminDTO(data as unknown as CursoAdminRow);
}
