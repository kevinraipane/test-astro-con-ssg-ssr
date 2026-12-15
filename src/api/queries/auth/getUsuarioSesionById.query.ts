import type { RuntimeEnvInput } from '../../config/env';
import { createAdminSupabaseClient } from '../../config/supabase';
import {
  mapRowToUsuarioSesionInterna,
  USUARIO_SESION_COLUMNS,
  type UsuarioSesionInterna,
  type UsuarioSesionRow,
} from '../../dto/usuario.dto';
import { mapPostgresError } from '../../errors/apiError';
import { validarUuidUsuario } from '../../validators/auth.validator';

/**
 * Obtiene el estado mínimo de sesión por UUID (sin hashes ni identificador).
 * Usado por session.ts para verificar que el usuario siga activo y con session_version vigente.
 */
export async function getUsuarioSesionById(
  id: string,
  runtimeEnv?: RuntimeEnvInput,
): Promise<UsuarioSesionInterna | null> {
  const validId = validarUuidUsuario(id);
  const client = createAdminSupabaseClient(runtimeEnv);

  const { data, error } = await client
    .from('usuarios')
    .select(USUARIO_SESION_COLUMNS)
    .eq('id', validId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error);
  }

  return data ? mapRowToUsuarioSesionInterna(data as unknown as UsuarioSesionRow) : null;
}
