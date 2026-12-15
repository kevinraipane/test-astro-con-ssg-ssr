import { getSessionSecret, type RuntimeEnvInput } from '../config/env';
import {
  mapToUsuarioSesionPublicaDTO,
  type LoginDTO,
  type UsuarioSesionPublicaDTO,
} from '../dto/usuario.dto';
import { ApiError } from '../errors/apiError';
import { getUsuarioByIdentificador } from '../queries/auth/getUsuarioByIdentificador.query';
import {
  actualizarIntentosLoginUsuario,
  incrementarSessionVersionUsuario,
} from '../queries/auth/updateEstadoLoginUsuario.query';
import {
  runDummyPasswordCheck,
  signSessionToken,
  verifyPassword,
} from '../security/crypto';

const MAX_INTENTOS_FALLIDOS = 5;
const DURACION_BLOQUEO_MS = 15 * 60 * 1000;
const MENSAJE_CREDENCIALES_INVALIDAS = 'Credenciales inválidas.';

export interface ResultadoAutenticacion {
  token: string;
  sesionPublica: UsuarioSesionPublicaDTO;
}

function estaBloqueado(bloqueadoHasta: string | null, ahoraMs: number): boolean {
  if (!bloqueadoHasta) return false;
  const hastaMs = Date.parse(bloqueadoHasta);
  return Number.isFinite(hastaMs) && hastaMs > ahoraMs;
}

/**
 * Autentica un usuario aislando UsuarioAuthRow, hashes y bloqueo por intentos fallidos.
 * Ejecuta PBKDF2 dummy cuando la cuenta no existe, está inactiva o bloqueada (anti-timing).
 */
export async function autenticarUsuario(
  loginDto: LoginDTO,
  runtimeEnv?: RuntimeEnvInput,
): Promise<ResultadoAutenticacion> {
  const ahoraMs = Date.now();
  const usuario = await getUsuarioByIdentificador(loginDto.identificador, runtimeEnv);

  if (!usuario || !usuario.activo || estaBloqueado(usuario.bloqueado_hasta, ahoraMs)) {
    await runDummyPasswordCheck(loginDto.password);
    throw new ApiError(401, 'UNAUTHORIZED', MENSAJE_CREDENCIALES_INVALIDAS);
  }

  const passwordValida = await verifyPassword(
    loginDto.password,
    usuario.password_salt,
    usuario.password_hash,
  );

  if (!passwordValida) {
    const intentosBase = usuario.bloqueado_hasta !== null ? 0 : usuario.intentos_fallidos;
    const nuevosIntentos = intentosBase + 1;
    const bloqueadoHasta =
      nuevosIntentos >= MAX_INTENTOS_FALLIDOS
        ? new Date(ahoraMs + DURACION_BLOQUEO_MS).toISOString()
        : null;

    await actualizarIntentosLoginUsuario(
      usuario.id,
      { intentosFallidos: nuevosIntentos, bloqueadoHasta },
      runtimeEnv,
    );
    throw new ApiError(401, 'UNAUTHORIZED', MENSAJE_CREDENCIALES_INVALIDAS);
  }

  if (usuario.intentos_fallidos > 0 || usuario.bloqueado_hasta !== null) {
    await actualizarIntentosLoginUsuario(
      usuario.id,
      { intentosFallidos: 0, bloqueadoHasta: null },
      runtimeEnv,
    );
  }

  const secret = getSessionSecret(runtimeEnv);
  const { token } = await signSessionToken(
    { sub: usuario.id, rol: usuario.rol, ver: usuario.session_version },
    secret,
    Math.floor(ahoraMs / 1000),
  );

  return {
    token,
    sesionPublica: mapToUsuarioSesionPublicaDTO({
      nombre: usuario.nombre,
      rol: usuario.rol,
    }),
  };
}

/** Incrementa session_version en BD para revocar de inmediato todas las cookies previas. */
export async function revocarSesionUsuario(
  userId: string,
  runtimeEnv?: RuntimeEnvInput,
): Promise<boolean> {
  return incrementarSessionVersionUsuario(userId, runtimeEnv);
}
