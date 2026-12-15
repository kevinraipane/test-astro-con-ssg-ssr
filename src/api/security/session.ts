import { getSessionSecret, type RuntimeEnvInput } from '../config/env';
import type { UsuarioSesionInterna } from '../dto/usuario.dto';
import { ApiError } from '../errors/apiError';
import { getUsuarioSesionById } from '../queries/auth/getUsuarioSesionById.query';
import { SESSION_TTL_SECONDS, verifySessionToken } from './crypto';

const COOKIE_NAME_HTTPS = '__Host-taller_session';
const COOKIE_NAME_LOCAL_HTTP = 'taller_session';

function isLocalHttpRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

function buildCookieAttributes(request: Request, maxAgeSeconds: number): string {
  const attrs = ['HttpOnly', 'Path=/', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`];
  if (!isLocalHttpRequest(request)) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

/** Devuelve el nombre de cookie según protocolo (fail-closed a __Host- en HTTPS/producción). */
export function getSessionCookieName(request: Request): string {
  return isLocalHttpRequest(request) ? COOKIE_NAME_LOCAL_HTTP : COOKIE_NAME_HTTPS;
}

/** Construye el header Set-Cookie endurecido para iniciar sesión. */
export function createSessionCookieHeader(token: string, request: Request): string {
  return `${getSessionCookieName(request)}=${token}; ${buildCookieAttributes(request, SESSION_TTL_SECONDS)}`;
}

/** Construye el header Set-Cookie con Max-Age=0 para limpiar la cookie en logout. */
export function createClearSessionCookieHeader(request: Request): string {
  return `${getSessionCookieName(request)}=; ${buildCookieAttributes(request, 0)}`;
}

/** Extrae el token de sesión del header Cookie sin fallback inseguro en HTTPS. */
export function extractSessionToken(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  const targetName = getSessionCookieName(request);
  for (const part of cookieHeader.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex <= 0) continue;

    const name = part.slice(0, separatorIndex).trim();
    if (name !== targetName) continue;

    const value = part.slice(separatorIndex + 1).trim();
    return value.length > 0 ? value : null;
  }

  return null;
}

/**
 * Valida la cookie de sesión en servidor: firma HMAC-SHA256, exp/iat y estado actual en BD
 * (usuario existente, activo, session_version vigente y rol coincidente).
 */
export async function getSessionFromRequest(
  request: Request,
  runtimeEnv?: RuntimeEnvInput,
): Promise<UsuarioSesionInterna | null> {
  const token = extractSessionToken(request);
  if (!token) return null;

  const secret = getSessionSecret(runtimeEnv);
  const payload = await verifySessionToken(token, secret);
  if (!payload) return null;

  let usuario: UsuarioSesionInterna | null;
  try {
    usuario = await getUsuarioSesionById(payload.sub, runtimeEnv);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'VALIDATION_ERROR') {
      return null;
    }
    throw error;
  }

  if (
    !usuario ||
    !usuario.activo ||
    usuario.sessionVersion !== payload.ver ||
    usuario.rol !== payload.rol
  ) {
    return null;
  }

  return usuario;
}

/** Exige sesión válida con rol admin; responde 401 sin sesión/revocada y 403 si el rol difiere. */
export async function requireAdminSession(
  request: Request,
  runtimeEnv?: RuntimeEnvInput,
): Promise<UsuarioSesionInterna> {
  const sesion = await getSessionFromRequest(request, runtimeEnv);
  if (!sesion) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Se requiere iniciar sesión.');
  }
  if (sesion.rol !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'No tenés permisos para realizar esta acción.');
  }
  return sesion;
}
