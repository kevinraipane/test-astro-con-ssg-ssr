import type { LoginDTO } from '../dto/usuario.dto.ts';
import { ApiError } from '../errors/apiError.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDENTIFICADOR_REGEX = /^[a-zA-Z0-9._@-]+$/;
const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_LOGIN_KEYS = new Set(['identificador', 'password']);

const IDENTIFICADOR_MIN = 3;
const IDENTIFICADOR_MAX = 120;
const PASSWORD_MIN = 1;
const PASSWORD_MAX = 128;

/** Valida formato estricto de UUID de usuario antes de consultar Supabase. */
export function validarUuidUsuario(id: unknown): string {
  if (typeof id !== 'string' || CONTROL_CHARS_REGEX.test(id)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Identificador de usuario inválido.', { id: 'UUID inválido.' });
  }
  const trimmed = id.trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Identificador de usuario inválido.', { id: 'UUID inválido.' });
  }
  return trimmed.toLowerCase();
}

/** Valida payload de POST /api/auth/login con allowlist estricta, charset seguro y tope anti-DoS. */
export function validarLoginPayload(input: unknown): LoginDTO {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo debe ser un objeto JSON válido.', {
      payload: 'Se esperaba un objeto JSON.',
    });
  }
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo debe ser un objeto JSON plano.', {
      payload: 'Estructura de objeto no permitida.',
    });
  }

  const raw = input as Record<string, unknown>;
  const fields: Record<string, string> = {};

  for (const key of Object.getOwnPropertyNames(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      fields.payload = 'El cuerpo contiene propiedades no permitidas.';
    } else if (!ALLOWED_LOGIN_KEYS.has(key)) {
      fields[key] = 'Propiedad no permitida.';
    }
  }

  let identificador = '';
  if (typeof raw.identificador !== 'string' || CONTROL_CHARS_REGEX.test(raw.identificador)) {
    fields.identificador = 'El identificador debe ser un texto válido sin caracteres de control.';
  } else {
    const trimmed = raw.identificador.trim();
    if (trimmed.length < IDENTIFICADOR_MIN || trimmed.length > IDENTIFICADOR_MAX) {
      fields.identificador = `El identificador debe tener entre ${IDENTIFICADOR_MIN} y ${IDENTIFICADOR_MAX} caracteres.`;
    } else if (!IDENTIFICADOR_REGEX.test(trimmed)) {
      fields.identificador = 'El identificador contiene caracteres no permitidos.';
    } else {
      identificador = trimmed;
    }
  }

  let password = '';
  if (typeof raw.password !== 'string' || CONTROL_CHARS_REGEX.test(raw.password)) {
    fields.password = 'La contraseña debe ser un texto válido sin caracteres de control.';
  } else if (raw.password.length < PASSWORD_MIN || raw.password.length > PASSWORD_MAX) {
    fields.password = `La contraseña debe tener entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres.`;
  } else {
    password = raw.password;
  }

  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Los datos de acceso no son válidos.', fields);
  }

  return { identificador, password };
}
