import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient } from '../../config/supabase';
import { ApiError, mapPostgresError } from '../../errors/apiError';
import { validarUuidCurso } from '../../validators/curso.validator';

export interface CursoEliminadoDTO {
  id: string;
  eliminado: true;
}

/** Elimina un curso por UUID y devuelve solo la confirmación sin exponer la fila borrada. */
export async function deleteCurso(
  id: string,
  runtimeEnv?: RuntimeEnvInput
): Promise<CursoEliminadoDTO> {
  const validId = validarUuidCurso(id);
  const client = createAdminSupabaseClient(runtimeEnv);

  const { data, error } = await client
    .from('cursos')
    .delete()
    .eq('id', validId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error);
  }
  if (!data) {
    throw new ApiError(404, 'NOT_FOUND', 'Curso no encontrado.');
  }

  return {
    id: (data as unknown as { id: string }).id,
    eliminado: true,
  };
}
