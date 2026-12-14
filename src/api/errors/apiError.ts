export type ApiErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT' | 'PAYLOAD_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE' | 'RATE_LIMITED' | 'INTERNAL_ERROR';

/** Error HTTP tipado de dominio/seguridad sin detalles internos de BD. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fields?: Record<string, string>;

  constructor(status: number, code: ApiErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (fields && Object.keys(fields).length > 0) this.fields = fields;
  }
}

/** Traduce errores de PostgreSQL/PostgREST a ApiError genéricos sin filtrar SQL. */
export function mapPostgresError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  const pgCode =
    typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? error.code
      : undefined;

  if (pgCode === '23514' || pgCode === '22P02') {
    return new ApiError(400, 'VALIDATION_ERROR', 'Los datos enviados no cumplen las reglas de validación.');
  }
  if (pgCode === '23505') {
    return new ApiError(409, 'CONFLICT', 'Ya existe un registro con los datos indicados.');
  }

  console.error(JSON.stringify({ level: 'error', event: 'db_query_failed', pgCode: pgCode ?? 'UNKNOWN' }));
  return new ApiError(500, 'INTERNAL_ERROR', 'Ocurrió un error interno en el servidor.');
}

/** Serializa respuestas de éxito con el envelope uniforme `{ data, ...extra }`. */
export function jsonOk<T>(
  data: T,
  options?: { status?: number; headers?: HeadersInit; extra?: Record<string, unknown> }
): Response {
  const headers = new Headers(options?.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  const body = options?.extra ? { data, ...options.extra } : { data };
  return new Response(JSON.stringify(body), {
    status: options?.status ?? 200,
    headers,
  });
}

/** Serializa ApiError o errores inesperados al formato uniforme `{ error: { code, message, fields? } }`. */
export function jsonError(error: unknown, headersInit?: HeadersInit): Response {
  let apiError: ApiError;
  if (error instanceof ApiError) {
    apiError = error;
  } else {
    console.error(JSON.stringify({ level: 'error', event: 'unhandled_api_error' }));
    apiError = new ApiError(500, 'INTERNAL_ERROR', 'Ocurrió un error interno en el servidor.');
  }

  const headers = new Headers(headersInit);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(
    JSON.stringify({
      error: {
        code: apiError.code,
        message: apiError.message,
        ...(apiError.fields ? { fields: apiError.fields } : {}),
      },
    }),
    { status: apiError.status, headers }
  );
}
