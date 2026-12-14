import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAdminSupabaseEnv, getPublicSupabaseEnv, type RuntimeEnvInput } from './env';

const SERVER_AUTH_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

/** Cliente Supabase con clave publishable sujeto a RLS y privilegios por columna. */
export function createPublicSupabaseClient(runtimeEnv?: RuntimeEnvInput): SupabaseClient {
  const { supabaseUrl, publishableKey } = getPublicSupabaseEnv(runtimeEnv);
  return createClient(supabaseUrl, publishableKey, SERVER_AUTH_OPTIONS);
}

/** Cliente Supabase administrativo (service_role), exclusivo para servidor autenticado y auth.service. */
export function createAdminSupabaseClient(runtimeEnv?: RuntimeEnvInput): SupabaseClient {
  const { supabaseUrl, serviceRoleKey } = getAdminSupabaseEnv(runtimeEnv);
  return createClient(supabaseUrl, serviceRoleKey, SERVER_AUTH_OPTIONS);
}
