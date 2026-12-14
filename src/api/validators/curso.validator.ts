import {
  DIAS_SEMANA_VALIDOS,
  type ActualizarCursoDTO,
  type CrearCursoDTO,
  type DiaValido,
} from '../dto/curso.dto.ts';
import { ApiError } from '../errors/apiError.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HORA_HHMM_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;
const DIAS_VALIDOS_SET = new Set<string>(DIAS_SEMANA_VALIDOS);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_KEYS = new Set([
  'nombre',
  'descripcion',
  'dias',
  'horaInicio',
  'horaFin',
  'precio',
  'cupoMaximo',
  'activo',
]);

const HORA_MIN_INICIO = 8 * 60;
const HORA_MAX_INICIO = 21 * 60;
const HORA_MAX_FIN = 22 * 60;
const DURACION_MIN = 60;
const DURACION_MAX = 240;

function toMinutos(horaHHMM: string): number {
  const [hh = '0', mm = '0'] = horaHHMM.split(':');
  return Number(hh) * 60 + Number(mm);
}

function validarTexto(valor: unknown, min: number, max: number, label: string): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof valor !== 'string') return { ok: false, error: `${label} debe ser un texto válido.` };
  if (CONTROL_CHARS_REGEX.test(valor)) return { ok: false, error: `${label} contiene caracteres no permitidos.` };
  const trimmed = valor.trim();
  if (trimmed.length < min || trimmed.length > max) {
    return { ok: false, error: `${label} debe tener entre ${min} y ${max} caracteres.` };
  }
  return { ok: true, value: trimmed };
}

function validarEntero(valor: unknown, min: number, max: number, label: string): { ok: true; value: number } | { ok: false; error: string } {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < min || valor > max) {
    return { ok: false, error: `${label} debe ser un entero entre ${min} y ${max}.` };
  }
  return { ok: true, value: valor };
}

function validarDias(valor: unknown): { ok: true; value: DiaValido[] } | { ok: false; error: string } {
  if (!Array.isArray(valor) || valor.length < 1 || valor.length > DIAS_SEMANA_VALIDOS.length) {
    return { ok: false, error: 'Debe seleccionar entre 1 y 6 días válidos (Lunes a Sábado).' };
  }
  const vistos = new Set<string>();
  const dias: DiaValido[] = [];
  for (const item of valor) {
    if (typeof item !== 'string' || !DIAS_VALIDOS_SET.has(item)) {
      return { ok: false, error: 'Solo se permiten días entre Lunes y Sábado (sin valores nulos).' };
    }
    if (vistos.has(item)) {
      return { ok: false, error: 'No se permiten días repetidos.' };
    }
    vistos.add(item);
    dias.push(item as DiaValido);
  }
  return { ok: true, value: dias };
}

function validarHora(valor: unknown, min: number, max: number, label: string): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof valor !== 'string' || CONTROL_CHARS_REGEX.test(valor) || !HORA_HHMM_REGEX.test(valor)) {
    return { ok: false, error: `${label} debe tener formato exacto HH:MM (sin segundos).` };
  }
  const mins = toMinutos(valor);
  if (mins < min || mins > max) {
    return { ok: false, error: `${label} está fuera del horario operativo permitido.` };
  }
  return { ok: true, value: valor };
}

function inspeccionarObjetoPlano(input: unknown): { raw: Record<string, unknown>; fields: Record<string, string> } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo debe ser un objeto JSON válido.', {
      payload: 'Se esperaba un objeto JSON.',
    });
  }
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'El cuerpo debe ser un objeto JSON plano.', {
      payload: 'Estructura de objeto no permitida.',
    });
  }
  const raw = input as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const key of Object.getOwnPropertyNames(raw)) {
    if (DANGEROUS_KEYS.has(key)) {
      fields.payload = 'El cuerpo contiene propiedades no permitidas.';
    } else if (!ALLOWED_KEYS.has(key)) {
      fields[key] = 'Propiedad no permitida.';
    }
  }
  return { raw, fields };
}

/** Valida formato estricto de UUID para parámetros :id antes de consultar Supabase. */
export function validarUuidCurso(id: unknown): string {
  if (typeof id !== 'string' || CONTROL_CHARS_REGEX.test(id)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Identificador de curso inválido.', { id: 'UUID inválido.' });
  }
  const trimmed = id.trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Identificador de curso inválido.', { id: 'UUID inválido.' });
  }
  return trimmed.toLowerCase();
}

/** Valida que horaFin > horaInicio y que la duración esté entre 60 y 240 minutos. */
export function validarCoherenciaHorario(horaInicio: string, horaFin: string): string | null {
  const diff = toMinutos(horaFin) - toMinutos(horaInicio);
  if (diff <= 0) return 'La hora de fin debe ser posterior a la hora de inicio.';
  if (diff < DURACION_MIN || diff > DURACION_MAX) {
    return 'La clase debe durar entre 1 y 4 horas (60 a 240 minutos).';
  }
  return null;
}

function validarCamposCurso(input: unknown, esCreacion: boolean): ActualizarCursoDTO {
  const { raw, fields } = inspeccionarObjetoPlano(input);
  const dto: ActualizarCursoDTO = {};
  const tiene = (k: string): boolean => Object.hasOwn(raw, k);

  if (!esCreacion && Object.getOwnPropertyNames(raw).length === 0) {
    fields.payload = 'Debe enviar al menos un campo permitido para actualizar.';
  }
  if (esCreacion || tiene('nombre')) {
    const res = validarTexto(raw.nombre, 3, 80, 'El nombre');
    if (res.ok) dto.nombre = res.value;
    else fields.nombre = res.error;
  }
  if (tiene('descripcion')) {
    const res = validarTexto(raw.descripcion, 0, 300, 'La descripción');
    if (res.ok) dto.descripcion = res.value;
    else fields.descripcion = res.error;
  } else if (esCreacion) {
    dto.descripcion = '';
  }
  if (esCreacion || tiene('dias')) {
    const res = validarDias(raw.dias);
    if (res.ok) dto.dias = res.value;
    else fields.dias = res.error;
  }
  if (esCreacion || tiene('horaInicio')) {
    const res = validarHora(raw.horaInicio, HORA_MIN_INICIO, HORA_MAX_INICIO, 'La hora de inicio');
    if (res.ok) dto.horaInicio = res.value;
    else fields.horaInicio = res.error;
  }
  if (esCreacion || tiene('horaFin')) {
    const res = validarHora(raw.horaFin, HORA_MIN_INICIO, HORA_MAX_FIN, 'La hora de fin');
    if (res.ok) dto.horaFin = res.value;
    else fields.horaFin = res.error;
  }
  if (dto.horaInicio !== undefined && dto.horaFin !== undefined) {
    const errHorario = validarCoherenciaHorario(dto.horaInicio, dto.horaFin);
    if (errHorario) fields.horaFin = errHorario;
  }
  if (esCreacion || tiene('precio')) {
    const res = validarEntero(raw.precio, 5000, 500000, 'El precio');
    if (res.ok) dto.precio = res.value;
    else fields.precio = res.error;
  }
  if (tiene('cupoMaximo')) {
    const res = validarEntero(raw.cupoMaximo, 1, 30, 'El cupo máximo');
    if (res.ok) dto.cupoMaximo = res.value;
    else fields.cupoMaximo = res.error;
  } else if (esCreacion) {
    dto.cupoMaximo = 10;
  }
  if (tiene('activo')) {
    if (typeof raw.activo === 'boolean') dto.activo = raw.activo;
    else fields.activo = 'El estado activo debe ser booleano (true o false).';
  } else if (esCreacion) {
    dto.activo = true;
  }

  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Los datos del curso no cumplen las reglas de negocio.', fields);
  }
  return dto;
}

/** Valida el payload de creación (POST /api/admin/cursos) con allowlist estricta y defaults. */
export function validarCrearCursoPayload(input: unknown): CrearCursoDTO {
  return validarCamposCurso(input, true) as CrearCursoDTO;
}

/** Valida el payload de actualización parcial (PATCH /api/admin/cursos/:id). */
export function validarActualizarCursoPayload(input: unknown): ActualizarCursoDTO {
  return validarCamposCurso(input, false);
}
