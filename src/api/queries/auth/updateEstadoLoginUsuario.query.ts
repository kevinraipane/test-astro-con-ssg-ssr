import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient } from '../../config/supabase';
import { ApiError, mapPostgresError } from '../../errors/apiError';
import { validarUuidUsuario } from '../../validators/auth.validator';

export interface EstadoIntentosLogin {
  intentosFallidos: number;
  bloqueadoHasta: string | null;
}

/** Actualiza intentos_fallidos y bloqueado_hasta tras un login fallido o exitoso. */
export async function actualizarIntentosLoginUsuario(
  id: string,
  estado: EstadoIntentosLogin,
  runtimeEnv?: RuntimeEnvInput,
): Promise<void> {
  const validId = validarUuidUsuario(id);
  if (!Number.isSafeInteger(estado.intentosFallidos) || estado.intentosFallidos < 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Estado de intentos de login inválido.');
  }

  const client = createAdminSupabaseClient(runtimeEnv);
  const { error } = await client
    .from('usuarios')
    .update({
      intentos_fallidos: estado.intentosFallidos,
      bloqueado_hasta: estado.bloqueadoHasta,
    })
    .eq('id', validId);

  if (error) {
    throw mapPostgresError(error);
  }
}

/** Incrementa session_version en BD para revocar de inmediato cualquier cookie previa del usuario. */
export async function incrementarSessionVersionUsuario(
  id: string,
  runtimeEnv?: RuntimeEnvInput,
): Promise<boolean> {
  const validId = validarUuidUsuario(id);
  const client = createAdminSupabaseClient(runtimeEnv);

  const { data: actual, error: selectError } = await client
    .from('usuarios')
    .select('session_version')
    .eq('id', validId)
    .maybeSingle();

  if (selectError) {
    throw mapPostgresError(selectError);
  }
  if (!actual) {
    return false;
  }

  const nextVersion = (actual as { session_version: number }).session_version + 1;
  const { error: updateError } = await client
    .from('usuarios')
    .update({ session_version: nextVersion })
    .eq('id', validId);

  if (updateError) {
    throw mapPostgresError(updateError);
  }

  return true;
}
