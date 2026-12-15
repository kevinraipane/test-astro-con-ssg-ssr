import type { APIRoute } from 'astro';
import { jsonError, jsonOk } from '../../../../api/errors/apiError';
import { createCurso } from '../../../../api/queries/cursos/createCurso.query';
import { getCursosAdmin } from '../../../../api/queries/cursos/getCursos.query';
import {
  CRUD_MAX_BODY_BYTES,
  guardJsonMutation,
  methodNotAllowed,
} from '../../../../api/security/requestGuard';
import { requireAdminSession } from '../../../../api/security/session';
import { validarCrearCursoPayload } from '../../../../api/validators/curso.validator';

export const prerender = false;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

export const GET: APIRoute = async ({ request, locals }) => {
  try {
    const runtimeEnv = locals.runtime?.env;
    await requireAdminSession(request, runtimeEnv);

    const cursos = await getCursosAdmin(runtimeEnv);
    return jsonOk(cursos, {
      status: 200,
      headers: NO_STORE_HEADERS,
      extra: { consultadoEn: new Date().toISOString() },
    });
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const runtimeEnv = locals.runtime?.env;
    await requireAdminSession(request, runtimeEnv);

    const rawBody = await guardJsonMutation(request, CRUD_MAX_BODY_BYTES);
    const dto = validarCrearCursoPayload(rawBody);
    const curso = await createCurso(dto, runtimeEnv);

    return jsonOk(curso, {
      status: 201,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const ALL: APIRoute = () => methodNotAllowed(['GET', 'POST']);
