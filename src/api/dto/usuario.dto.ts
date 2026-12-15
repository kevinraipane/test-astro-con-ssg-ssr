import type { RolUsuario } from '../security/crypto.ts';

export type { RolUsuario };

/** Proyección explícita para autenticación (solo uso interno en auth.service.ts). */
export const USUARIO_AUTH_COLUMNS =
  'id, identificador, nombre, rol, password_hash, password_salt, activo, session_version, intentos_fallidos, bloqueado_hasta' as const;

/** Proyección explícita para validar sesión vigente (nunca incluye hashes ni identificador). */
export const USUARIO_SESION_COLUMNS =
  'id, nombre, rol, activo, session_version' as const;

/** Fila interna con credenciales hasheadas; prohibido exponer fuera de src/api/services/. */
export interface UsuarioAuthRow {
  id: string;
  identificador: string;
  nombre: string;
  rol: RolUsuario;
  password_hash: string;
  password_salt: string;
  activo: boolean;
  session_version: number;
  intentos_fallidos: number;
  bloqueado_hasta: string | null;
}

/** Fila interna proyectada para verificación de sesión (no sale de src/api/). */
export interface UsuarioSesionRow {
  id: string;
  nombre: string;
  rol: RolUsuario;
  activo: boolean;
  session_version: number;
}

/** Modelo interno en camelCase para validación de sesión en servidor. */
export interface UsuarioSesionInterna {
  id: string;
  nombre: string;
  rol: RolUsuario;
  activo: boolean;
  sessionVersion: number;
}

/** DTO mínimo devuelto por /api/auth/login (sin id, sin identificador/DNI, sin hashes). */
export interface UsuarioSesionPublicaDTO {
  nombre: string;
  rol: RolUsuario;
}

/** DTO de entrada validado para POST /api/auth/login. */
export interface LoginDTO {
  identificador: string;
  password: string;
}

/** Traduce una fila de sesión de PostgreSQL al modelo interno de verificación. */
export function mapRowToUsuarioSesionInterna(row: UsuarioSesionRow): UsuarioSesionInterna {
  return {
    id: row.id,
    nombre: row.nombre,
    rol: row.rol,
    activo: row.activo,
    sessionVersion: row.session_version,
  };
}

/** Proyecta únicamente los datos públicos seguros de sesión hacia el cliente HTTP. */
export function mapToUsuarioSesionPublicaDTO(
  usuario: Pick<UsuarioSesionInterna, 'nombre' | 'rol'>,
): UsuarioSesionPublicaDTO {
  return {
    nombre: usuario.nombre,
    rol: usuario.rol,
  };
}
