import type { APIRoute } from 'astro';
import { jsonError, jsonOk } from '../../../../api/errors/apiError';
import { deleteCurso } from '../../../../api/queries/cursos/deleteCurso.query';
import { getCursoAdminById } from '../../../../api/queries/cursos/getCursoById.query';
import { updateCurso } from '../../../../api/queries/cursos/updateCurso.query';
import {
  assertSameOrigin,
  CRUD_MAX_BODY_BYTES,
  guardJsonMutation,
  methodNotAllowed,
} from '../../../../api/security/requestGuard';
import { requireAdminSession } from '../../../../api/security/session';
import {
  validarActualizarCursoPayload,
  validarUuidCurso,
} from '../../../../api/validators/curso.validator';

export const prerender = false;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

export const GET: APIRoute = async ({ params, request, locals }) => {
  try {
    const runtimeEnv = locals.runtime?.env;
    await requireAdminSession(request, runtimeEnv);

    const id = validarUuidCurso(params.id);
    const curso = await getCursoAdminById(id, runtimeEnv);
    return jsonOk(curso, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  try {
    const runtimeEnv = locals.runtime?.env;
    await requireAdminSession(request, runtimeEnv);

    const rawBody = await guardJsonMutation(request, CRUD_MAX_BODY_BYTES);
    const id = validarUuidCurso(params.id);
    const dto = validarActualizarCursoPayload(rawBody);
    const curso = await updateCurso(id, dto, runtimeEnv);

    return jsonOk(curso, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  try {
    const runtimeEnv = locals.runtime?.env;
    await requireAdminSession(request, runtimeEnv);
    assertSameOrigin(request);

    const id = validarUuidCurso(params.id);
    const resultado = await deleteCurso(id, runtimeEnv);
    return jsonOk(resultado, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return jsonError(error, NO_STORE_HEADERS);
  }
};

export const ALL: APIRoute = () => methodNotAllowed(['GET', 'PATCH', 'DELETE']);
