import type { APIRoute } from 'astro';
import { jsonError, jsonOk } from '../../../api/errors/apiError';
import { getCursoPublicoById } from '../../../api/queries/cursos/getCursoById.query';
import { methodNotAllowed } from '../../../api/security/requestGuard';
import { validarUuidCurso } from '../../../api/validators/curso.validator';

export const prerender = false;

export const GET: APIRoute = async ({ params, locals }) => {
  try {
    const id = validarUuidCurso(params.id);
    const curso = await getCursoPublicoById(id, locals.runtime?.env);
    return jsonOk(curso, { status: 200 });
  } catch (error) {
    return jsonError(error);
  }
};

export const ALL: APIRoute = () => methodNotAllowed(['GET']);
