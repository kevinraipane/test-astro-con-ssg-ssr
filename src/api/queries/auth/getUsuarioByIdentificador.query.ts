import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient } from '../../config/supabase';
import { USUARIO_AUTH_COLUMNS, type UsuarioAuthRow } from '../../dto/usuario.dto';
import { mapPostgresError } from '../../errors/apiError';

/**
 * Busca un usuario por identificador con proyección explícita.
 * Uso interno exclusivo de src/api/services/auth.service.ts (incluye hash y salt).
 */
export async function getUsuarioByIdentificador(
  identificador: string,
  runtimeEnv?: RuntimeEnvInput,
): Promise<UsuarioAuthRow | null> {
  const client = createAdminSupabaseClient(runtimeEnv);
  const { data, error } = await client
    .from('usuarios')
    .select(USUARIO_AUTH_COLUMNS)
    .eq('identificador', identificador)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error);
  }

  return data ? (data as unknown as UsuarioAuthRow) : null;
}
