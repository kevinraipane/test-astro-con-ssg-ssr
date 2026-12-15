import type { APIRoute } from 'astro';
import { jsonError, jsonOk } from '../../../api/errors/apiError';
import { getCursosPublicos } from '../../../api/queries/cursos/getCursos.query';
import { methodNotAllowed } from '../../../api/security/requestGuard';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  try {
    const cursos = await getCursosPublicos(locals.runtime?.env);
    return jsonOk(cursos, {
      status: 200,
      extra: { consultadoEn: new Date().toISOString() },
    });
  } catch (error) {
    return jsonError(error);
  }
};

export const ALL: APIRoute = () => methodNotAllowed(['GET']);
