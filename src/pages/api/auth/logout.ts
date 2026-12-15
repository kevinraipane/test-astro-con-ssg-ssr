import type { APIRoute } from 'astro';
import { jsonError, jsonOk } from '../../../api/errors/apiError';
import { assertSameOrigin, methodNotAllowed } from '../../../api/security/requestGuard';
import {
  createClearSessionCookieHeader,
  getSessionFromRequest,
} from '../../../api/security/session';
import { revocarSesionUsuario } from '../../../api/services/auth.service';

export const prerender = false;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    assertSameOrigin(request);

    const runtimeEnv = locals.runtime?.env;
    const sesion = await getSessionFromRequest(request, runtimeEnv);
    if (sesion) {
      await revocarSesionUsuario(sesion.id, runtimeEnv);
    }

    return jsonOk(
      { cerrado: true },
      {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          'Set-Cookie': createClearSessionCookieHeader(request),
        },
      },
    );
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const ALL: APIRoute = () => methodNotAllowed(['POST']);
