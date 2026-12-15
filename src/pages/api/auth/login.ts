import type { APIRoute } from 'astro';
import { jsonError, jsonOk } from '../../../api/errors/apiError';
import {
  AUTH_MAX_BODY_BYTES,
  guardJsonMutation,
  methodNotAllowed,
} from '../../../api/security/requestGuard';
import { createSessionCookieHeader } from '../../../api/security/session';
import { autenticarUsuario } from '../../../api/services/auth.service';
import { validarLoginPayload } from '../../../api/validators/auth.validator';

export const prerender = false;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const rawBody = await guardJsonMutation(request, AUTH_MAX_BODY_BYTES);
    const loginDto = validarLoginPayload(rawBody);
    const { token, sesionPublica } = await autenticarUsuario(loginDto, locals.runtime?.env);

    return jsonOk(sesionPublica, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        'Set-Cookie': createSessionCookieHeader(token, request),
      },
    });
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const ALL: APIRoute = () => methodNotAllowed(['POST']);
