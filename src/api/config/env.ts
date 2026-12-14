import { ApiError } from '../errors/apiError';

export interface RuntimeEnvInput {
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SESSION_SECRET?: string;
}

type EnvKey = keyof RuntimeEnvInput;

const SESSION_SECRET_MIN_LEN = 32;
const EXAMPLE_SECRET_PLACEHOLDER = '<secreto_aleatorio_min_32_caracteres>';

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function readVar(key: EnvKey, runtimeEnv?: RuntimeEnvInput): string | undefined {
  const metaEnv = import.meta.env as Record<string, string | boolean | undefined> | undefined;
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return nonEmpty(runtimeEnv?.[key]) ?? nonEmpty(metaEnv?.[key]) ?? nonEmpty(procEnv?.[key]);
}

function requireVar(key: EnvKey, runtimeEnv?: RuntimeEnvInput): string {
  const value = readVar(key, runtimeEnv);
  if (!value) {
    console.error(JSON.stringify({ level: 'error', event: 'env_missing', key }));
    throw new ApiError(500, 'INTERNAL_ERROR', 'Configuración del servidor incompleta.');
  }
  return value;
}

function parseSupabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      throw new Error('non-https');
    }
    return parsed.origin;
  } catch {
    console.error(JSON.stringify({ level: 'error', event: 'env_invalid', key: 'SUPABASE_URL' }));
    throw new ApiError(500, 'INTERNAL_ERROR', 'Configuración del servidor incompleta.');
  }
}

/** Obtiene credenciales públicas (RLS) para lectura desde servidor. */
export function getPublicSupabaseEnv(runtimeEnv?: RuntimeEnvInput): {
  supabaseUrl: string;
  publishableKey: string;
} {
  const supabaseUrl = parseSupabaseUrl(requireVar('SUPABASE_URL', runtimeEnv));
  const publishableKey = requireVar('SUPABASE_PUBLISHABLE_KEY', runtimeEnv);
  return { supabaseUrl, publishableKey };
}

/** Obtiene credenciales administrativas exclusivas para rutas /api/admin/* y auth. */
export function getAdminSupabaseEnv(runtimeEnv?: RuntimeEnvInput): {
  supabaseUrl: string;
  serviceRoleKey: string;
} {
  const supabaseUrl = parseSupabaseUrl(requireVar('SUPABASE_URL', runtimeEnv));
  const serviceRoleKey = requireVar('SUPABASE_SERVICE_ROLE_KEY', runtimeEnv);
  const publishableKey = readVar('SUPABASE_PUBLISHABLE_KEY', runtimeEnv);

  if (publishableKey && serviceRoleKey === publishableKey) {
    console.error(JSON.stringify({ level: 'error', event: 'env_key_collision' }));
    throw new ApiError(500, 'INTERNAL_ERROR', 'Configuración del servidor incompleta.');
  }

  return { supabaseUrl, serviceRoleKey };
}

/** Obtiene y valida el secreto HMAC de sesión (mínimo 32 caracteres). */
export function getSessionSecret(runtimeEnv?: RuntimeEnvInput): string {
  const secret = requireVar('SESSION_SECRET', runtimeEnv);
  if (secret.length < SESSION_SECRET_MIN_LEN || secret === EXAMPLE_SECRET_PLACEHOLDER) {
    console.error(JSON.stringify({ level: 'error', event: 'env_invalid', key: 'SESSION_SECRET' }));
    throw new ApiError(500, 'INTERNAL_ERROR', 'Configuración del servidor incompleta.');
  }
  return secret;
}
