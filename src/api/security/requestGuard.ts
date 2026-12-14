import { ApiError, jsonError } from '../errors/apiError.ts';

export const AUTH_MAX_BODY_BYTES = 4 * 1024;
export const CRUD_MAX_BODY_BYTES = 16 * 1024;

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function concatChunks(chunks: readonly Uint8Array[], totalBytes: number): Uint8Array {
  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/** Valida protección CSRF Same-Origin mediante Origin y Sec-Fetch-Site (fail-closed). */
export function assertSameOrigin(request: Request): void {
  const expectedOrigin = new URL(request.url).origin;
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite !== undefined && secFetchSite !== 'same-origin') {
    throw new ApiError(403, 'FORBIDDEN', 'Origen de petición no permitido.');
  }

  const origin = request.headers.get('origin')?.trim();
  if (origin !== undefined) {
    if (origin !== expectedOrigin) {
      throw new ApiError(403, 'FORBIDDEN', 'Origen de petición no permitido.');
    }
    return;
  }

  if (secFetchSite !== 'same-origin') {
    throw new ApiError(403, 'FORBIDDEN', 'Origen de petición no permitido.');
  }
}

/** Valida Content-Type JSON (415) y lee el stream con tope de bytes (413) sin buffering ilimitado. */
export async function readJsonBody(request: Request, maxBytes = CRUD_MAX_BODY_BYTES): Promise<unknown> {
  const mediaType = (request.headers.get('content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'El tipo de contenido debe ser application/json.');
  }

  const contentLength = request.headers.get('content-length')?.trim();
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'El cuerpo de la petición excede el límite permitido.');
  }

  if (!request.body) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo JSON es obligatorio.', {
      payload: 'El cuerpo de la petición está vacío.',
    });
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'El cuerpo de la petición excede el límite permitido.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo JSON es obligatorio.', {
      payload: 'El cuerpo de la petición está vacío.',
    });
  }

  try {
    const text = utf8Decoder.decode(concatChunks(chunks, totalBytes));
    if (text.trim().length === 0) {
      throw new Error('empty');
    }
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo JSON está malformado.', {
      payload: 'Se esperaba un objeto JSON válido.',
    });
  }
}

/** Valida Same-Origin y parsea JSON con límite de tamaño para endpoints POST/PATCH. */
export async function guardJsonMutation(request: Request, maxBytes = CRUD_MAX_BODY_BYTES): Promise<unknown> {
  assertSameOrigin(request);
  return readJsonBody(request, maxBytes);
}

/** Devuelve respuesta 405 Method Not Allowed uniforme con header Allow. */
export function methodNotAllowed(allowedMethods: readonly string[]): Response {
  return jsonError(new ApiError(405, 'METHOD_NOT_ALLOWED', 'Método HTTP no permitido.'), {
    Allow: allowedMethods.join(', '),
  });
}
