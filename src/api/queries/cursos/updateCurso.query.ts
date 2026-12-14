import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient } from '../../config/supabase';
import {
  CURSO_ADMIN_COLUMNS,
  mapActualizarCursoDtoToUpdate,
  mapRowToCursoAdminDTO,
  type ActualizarCursoDTO,
  type CursoAdminDTO,
  type CursoAdminRow,
} from '../../dto/curso.dto';
import { ApiError, mapPostgresError } from '../../errors/apiError';
import { validarCoherenciaHorario, validarUuidCurso } from '../../validators/curso.validator';
import { getCursoAdminById } from './getCursoById.query';

/** Actualiza parcialmente un curso validando coherencia de horarios cuando llega un único límite. */
export async function updateCurso(
  id: string,
  dto: ActualizarCursoDTO,
  runtimeEnv?: RuntimeEnvInput
): Promise<CursoAdminDTO> {
  const validId = validarUuidCurso(id);
  const updateRow = mapActualizarCursoDtoToUpdate(dto);

  if (Object.keys(updateRow).length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Los datos del curso no cumplen las reglas de negocio.', {
      payload: 'Debe enviar al menos un campo permitido para actualizar.',
    });
  }

  // En PATCH parcial con solo horaInicio o solo horaFin, combinamos contra el estado actual antes del UPDATE.
  const soloUnLimiteHorario = (dto.horaInicio !== undefined) !== (dto.horaFin !== undefined);
  if (soloUnLimiteHorario) {
    const actual = await getCursoAdminById(validId, runtimeEnv);
    const horaInicioEfectiva = dto.horaInicio ?? actual.horaInicio;
    const horaFinEfectiva = dto.horaFin ?? actual.horaFin;
    const errorHorario = validarCoherenciaHorario(horaInicioEfectiva, horaFinEfectiva);

    if (errorHorario) {
      const campo = dto.horaInicio !== undefined ? 'horaInicio' : 'horaFin';
      throw new ApiError(400, 'VALIDATION_ERROR', 'Los datos del curso no cumplen las reglas de negocio.', {
        [campo]: errorHorario,
      });
    }
  }

  const client = createAdminSupabaseClient(runtimeEnv);
  const { data, error } = await client
    .from('cursos')
    .update(updateRow)
    .eq('id', validId)
    .select(CURSO_ADMIN_COLUMNS)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error);
  }
  if (!data) {
    throw new ApiError(404, 'NOT_FOUND', 'Curso no encontrado.');
  }

  return mapRowToCursoAdminDTO(data as unknown as CursoAdminRow);
}
